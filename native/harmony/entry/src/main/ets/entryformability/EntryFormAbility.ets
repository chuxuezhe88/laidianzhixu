/**
 * 服务卡片提供方（窗口小工具）。
 *
 * 它只做一件事：把磁盘上的快照交给卡片，并记住桌面上有哪些卡片实例。
 * **不做任何计算** —— 快照是页面算好的，卡片是原生画的，这一层只是搬运。
 *
 * 关键时序约束（协议 §8 + 鸿蒙卡片框架）：
 *   onAddForm 的返回值是**同步**的，而读 preferences 是**异步**的。
 *   所以 onAddForm 先同步返回「本进程内存里的最后一份快照」（首次添加时是 '{}'，
 *   卡片会显示「打开 App 刷新」），随后异步读盘并立刻 updateForm 把真实数据推上去。
 *   拿不到内存副本时宁可先给空 —— 也绝不阻塞返回值去等 IO。
 */
import { FormExtensionAbility, formBindingData, formInfo } from '@kit.FormKit';
import { Want } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { EMPTY_FORM_DATA } from '../widget/WidgetSnapshot';
import { WidgetStore } from '../widget/WidgetStore';

/**
 * 本进程内最后一次成功读到的快照。
 * 同一进程里添加第二张卡时，可以直接返回它，省掉一轮「先显示打开 App 刷新再闪一下」。
 */
let cachedRaw: string = EMPTY_FORM_DATA;

export default class EntryFormAbility extends FormExtensionAbility {
  /**
   * 卡片被添加到桌面。
   *
   * 返回 formBindingData，卡片侧用 @LocalStorageProp('formData') 接这个字符串。
   * 载荷只有一个键 formData —— 理由见 WidgetStore.refreshForm 的注释。
   */
  onAddForm(want: Want): formBindingData.FormBindingData {
    const formId = EntryFormAbility.readFormId(want);
    // 异步补齐：读盘 → 记 formId → 立刻推一次。不能 await（本方法签名是同步的）
    WidgetStore.registerForm(this.context, formId).then((raw: string): void => {
      cachedRaw = raw;
    }).catch((err: BusinessError): void => {
      console.error('[WBWidget] onAddForm hydrate failed: ' + String(err.code));
    });

    const payload: Record<string, string> = { 'formData': cachedRaw };
    return formBindingData.createFormBindingData(payload);
  }

  /** 卡片被从桌面移除：忘掉这个 formId，否则以后每次刷新都会对着一具尸体失败 */
  onRemoveForm(formId: string): void {
    WidgetStore.unregisterForm(this.context, formId).catch((err: BusinessError): void => {
      console.warn('[WBWidget] onRemoveForm failed: ' + String(err.code));
    });
  }

  /**
   * 定时刷新回调（form_config.json 里 updateEnabled=true / scheduledUpdateTime=00:10）。
   *
   * 卡片自己会按「本机今天」重算倒计时，但**没人重绘就不会重算**。
   * 每天 00:10 这一次重推，是让跨零点后数字能自己走一格的保障。
   */
  onUpdateForm(formId: string): void {
    WidgetStore.pushToForm(this.context, formId).then((raw: string): void => {
      cachedRaw = raw;
    }).catch((err: BusinessError): void => {
      console.warn('[WBWidget] onUpdateForm failed: ' + String(err.code));
    });
  }

  /**
   * 从 want 里取卡片实例 id。
   * 键名用框架常量 formInfo.FormParam.IDENTITY_KEY，不要手写字符串。
   */
  private static readFormId(want: Want): string {
    try {
      const params = want.parameters;
      if (params === undefined || params === null) {
        return '';
      }
      const raw: Object = params[formInfo.FormParam.IDENTITY_KEY];
      if (typeof raw === 'string') {
        return raw as string;
      }
      return '';
    } catch (e) {
      return '';
    }
  }
}
