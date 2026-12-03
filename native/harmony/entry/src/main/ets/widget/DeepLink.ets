/**
 * 深链信箱：EntryAbility（want.parameters.page） → 页面（点导航）。
 *
 * 为什么不用 AppStorage：这个信箱的读者是 Web 容器的控制器，不是某个组件状态；
 * 而且 onNewWant（应用已在后台时被再次拉起）需要在**任意时刻**把 id 塞进来，
 * 页面侧只在自己的 onPageEnd 里取。一个模块级静态对象比全局 UI 状态更贴合语义，
 * 也不会因为页面重建而丢掉尚未消费的跳转意图。
 *
 * 约束：EntryAbility 与 Index 在同一个 ArkTS 运行时（同一 UIAbility 进程）内，
 * 静态字段是共享的。跨进程（比如卡片进程）拿不到，这里也不需要。
 */
import { isValidPageId } from './WidgetSnapshot';

export class DeepLink {
  /** 尚未被页面消费的页 id；空串表示没有待处理的跳转 */
  private static pending: string = '';

  /** 页面注册的回调；页面销毁后置空，避免对着已卸载的控制器调 runJavaScript */
  private static listener: (() => void) | null = null;

  /**
   * 投递一个跳转意图。id 不合白名单直接丢弃 —— 它会被拼进 runJavaScript 的字符串，
   * 是唯一一条从 want 直达 JS 执行的通路。
   *
   * @param pageId 页面 id，只允许 [a-z]{1,16}
   */
  static set(pageId: string): void {
    if (!isValidPageId(pageId)) {
      return;
    }
    DeepLink.pending = pageId;
    DeepLink.notify();
  }

  /** 看一眼待处理的 id，不消费 */
  static peek(): string {
    return DeepLink.pending;
  }

  /** 取走待处理的 id（取走即清空，保证一次意图只跳一次） */
  static consume(): string {
    const id = DeepLink.pending;
    DeepLink.pending = '';
    return id;
  }

  /**
   * 页面在 aboutToAppear 里注册。注册时立刻回调一次：
   * 冷启动时 onCreate 早于页面创建，pending 已经在了，注册即触发才能不丢意图。
   */
  static bind(listener: () => void): void {
    DeepLink.listener = listener;
    DeepLink.notify();
  }

  /** 页面在 aboutToDisappear 里注销 */
  static unbind(): void {
    DeepLink.listener = null;
  }

  private static notify(): void {
    const listener = DeepLink.listener;
    if (listener === null) {
      return;
    }
    try {
      listener();
    } catch (e) {
      console.warn('[WBWidget] deep link listener threw');
    }
  }
}
