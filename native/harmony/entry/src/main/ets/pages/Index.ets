/**
 * Web 壳：装同一份 index.html，并把页面的快照接过来落盘 + 刷卡片。
 *
 * 这一层只有两个职责，不要往里加业务：
 *   ① 给 Web 组件正确的能力开关（PRD H-F02）
 *   ② 把 WBWidget.publish(json) 变成「落盘 + updateForm」
 *
 * 页面 HTML 不在仓库里：由 native/sync-page.sh 拷到 resources/rawfile/index.html。
 * 本文件只认 $rawfile('index.html') 这一个路径。
 */
import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import {
  Envelope,
  HARD_LIMIT_BYTES,
  SOFT_LIMIT_BYTES,
  isValidPageId,
  parseSnapshot,
  utf8ByteLength
} from '../widget/WidgetSnapshot';
import { WidgetStore } from '../widget/WidgetStore';
import { DeepLink } from '../widget/DeepLink';

/**
 * 注入到页面 window.WBWidget 的对象。
 *
 * 用「类 + 构造注入」而不是内联对象字面量：ArkTS 对对象字面量的类型收敛要求更高，
 * 而 javaScriptProxy 的 object 参数声明成 Object，内联字面量在部分 SDK 版本上会报
 * "object literal must correspond to some explicitly declared class or interface"。
 * 行为与官方样例完全一致：name + methodList + controller 三件套不变。
 */
class WidgetBridge {
  private readonly ctx: common.Context;

  constructor(ctx: common.Context) {
    this.ctx = ctx;
  }

  /**
   * 页面调用的唯一方法。契约见 docs/ARCH-Widget-Bridge.md §2。
   *
   * **必须同步返回**：
   *   javaScriptProxy 的方法调用运行在 WebView 的 JS 主线程上，一旦 await，
   *   页面的 doSave() 链就会被一次落盘 IO 挂住 —— 表现是顶栏永远停在「保存中」。
   *   所以这里只做「同步校验 + 发起异步任务」，落盘与刷新全部丢到后台。
   *
   * **绝不向 JS 抛异常**：整段包 try/catch，异常只进日志。
   */
  publish(json: string): void {
    try {
      handlePublish(this.ctx, json);
    } catch (e) {
      console.error('[WBWidget] publish threw');
    }
  }
}

/** 实际的校验 + 落盘编排。抽成模块函数，方便 WidgetBridge 只做一个薄壳 */
function handlePublish(ctx: common.Context, json: string): void {
  if (typeof json !== 'string' || json.length === 0) {
    return;
  }
  const bytes = utf8ByteLength(json);
  if (bytes > HARD_LIMIT_BYTES) {
    // 协议 §7：硬上限 8KB，超了可以拒收。这里拒收而不是截断 —— 截断出来的 JSON 一定不合法
    console.warn('[WBWidget] rejected: ' + String(bytes) + ' bytes over hard limit');
    return;
  }
  if (bytes > SOFT_LIMIT_BYTES) {
    console.warn('[WBWidget] over soft limit: ' + String(bytes) + ' bytes');
  }

  const env: Envelope | null = parseSnapshot(json);
  if (env === null) {
    // 协议 §6：解析失败 / 必填缺失 / 版本超前 → 整包忽略，保留上一次成功的快照
    return;
  }

  // 故意不 await：见 publish() 的注释
  WidgetStore.persist(ctx, env).then((): void => {
    console.info('[WBWidget] snapshot persisted');
  }).catch((err: BusinessError): void => {
    console.error('[WBWidget] persist failed: ' + String(err.code) + ' ' + err.message);
  });
}

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  // 桥自带 Context：publish 里要用它落盘，而 publish 的执行上下文不是组件，拿不到 this
  private bridge: WidgetBridge = new WidgetBridge(getContext(this) as common.UIAbilityContext);
  /** 页面是否已经 load 完。只有 load 完才有 document，才能点导航 */
  private pageReady: boolean = false;

  aboutToAppear(): void {
    // 注册深链监听。bind 会立刻回调一次，保证冷启动时 want 里带的 page 不丢
    DeepLink.bind((): void => {
      this.tryNavigate();
    });
  }

  aboutToDisappear(): void {
    DeepLink.unbind();
  }

  /**
   * 深链跳转。页面**没有**暴露全局跳转函数，只能模拟点击左侧/抽屉里的导航项。
   *
   * 页 id 已经在 DeepLink.set 里做过白名单（[a-z]{1,16}），这里再校验一次：
   * 它会被拼进 runJavaScript 的字符串，是唯一一条直达 JS 执行的路径，不值得省这一步。
   */
  private tryNavigate(): void {
    if (!this.pageReady) {
      return;
    }
    const pending = DeepLink.peek();
    if (pending.length === 0) {
      return;
    }
    if (!isValidPageId(pending)) {
      DeepLink.consume();
      return;
    }
    const page = DeepLink.consume();
    const script = '(function(){var e=document.querySelector(\'.nav-link[data-page="' + page +
      '"]\');if(e)e.click();})()';
    try {
      this.controller.runJavaScript(script, (err: BusinessError, result: string) => {
        if (err) {
          console.error('[WBWidget] deep link failed: ' + String(err.code));
          return;
        }
        console.info('[WBWidget] deep link -> ' + page);
      });
    } catch (e) {
      console.error('[WBWidget] deep link threw');
    }
  }

  build() {
    Column() {
      Web({ src: $rawfile('index.html'), controller: this.controller })
        // 注入必须早于页面脚本执行：页面 boot() 首帧就会推一次快照
        .javaScriptProxy({
          object: this.bridge,
          name: 'WBWidget',
          methodList: ['publish'],
          controller: this.controller
        })
        // 漏掉 domStorageAccess 会让 localStorage 静默失效（PRD H-F02 的重点）
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .databaseAccess(true)
        // 页面全部来自 rawfile，不需要文件系统访问
        .fileAccess(false)
        .onPageBegin(() => {
          // 新一次加载：document 会被重建，之前记住的 ready 状态作废
          this.pageReady = false;
        })
        .onPageEnd(() => {
          this.pageReady = true;
          this.tryNavigate();
        })
        .width('100%')
        .height('100%')
    }
    .width('100%')
    .height('100%')
    // 固定深色：与页面同色，消除首帧白闪
    .backgroundColor('#191919')
  }
}
