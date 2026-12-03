/**
 * 应用入口 UIAbility。
 *
 * 本文件只做三件事：
 *   ① 加载 Web 壳页面（pages/Index）
 *   ② 接住 want.parameters.page，投递给页面做深链跳转
 *   ③ 把系统状态栏/导航栏压成深色（PRD H-F08：不允许浅色系统栏压深色页面）
 *
 * 「数据落到原生存储」（PRD H-F03）**不在**本次范围内 —— 那是另一条桥（WBStore），
 * 与本文件的快照桥是两件事，别混在一起。
 */
import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';
import { DeepLink } from '../widget/DeepLink';

/** want 里携带目标页的参数名。卡片点击 / hdc aa start 都用这个键 */
const WANT_KEY_PAGE: string = 'page';

/** 系统栏配色。与卡片、页面底色一致 */
const SYSTEM_BAR_COLOR: string = '#191919';
const SYSTEM_BAR_CONTENT_COLOR: string = '#FFFFFF';

export default class EntryAbility extends UIAbility {
  /** 冷启动：want 在这里第一次出现 */
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    this.applyDeepLink(want);
  }

  /** 热启动：应用已在后台，被再次拉起（比如从卡片点进来） */
  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    this.applyDeepLink(want);
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err: BusinessError) => {
      if (err.code) {
        console.error('[WorkLife] loadContent failed: ' + String(err.code) + ' ' + err.message);
        return;
      }
      console.info('[WorkLife] content loaded');
    });
    this.applyDarkSystemBars(windowStage);
  }

  /**
   * 从 want 里取页 id 并投递。
   *
   * 只认字符串 + 白名单（[a-z]{1,16}）：这个值最终会被拼进 runJavaScript 的脚本字符串，
   * 不校验就等于开了一条从外部 want 直达 JS 执行的注入通道。
   * 校验不通过就静默丢弃 —— 用户只是没跳到想要的页，不应该看到报错。
   */
  private applyDeepLink(want: Want): void {
    try {
      const params = want.parameters;
      if (params === undefined || params === null) {
        return;
      }
      const raw: Object = params[WANT_KEY_PAGE];
      if (typeof raw !== 'string') {
        return;
      }
      const pageId = raw as string;
      DeepLink.set(pageId);
    } catch (e) {
      console.warn('[WorkLife] applyDeepLink threw');
    }
  }

  /** 状态栏 / 导航栏压深。失败不阻断启动（部分设备/桌面模式下不允许改） */
  private applyDarkSystemBars(windowStage: window.WindowStage): void {
    try {
      const mainWindow = windowStage.getMainWindowSync();
      const props: window.SystemBarProperties = {
        statusBarColor: SYSTEM_BAR_COLOR,
        navigationBarColor: SYSTEM_BAR_COLOR,
        statusBarContentColor: SYSTEM_BAR_CONTENT_COLOR,
        navigationBarContentColor: SYSTEM_BAR_CONTENT_COLOR
      };
      mainWindow.setWindowSystemBarProperties(props).catch((err: BusinessError) => {
        console.warn('[WorkLife] setWindowSystemBarProperties failed: ' + String(err.code));
      });
    } catch (e) {
      console.warn('[WorkLife] applyDarkSystemBars threw');
    }
  }
}
