/**
 * 快照落盘 + 卡片刷新。
 *
 * 存储：@ohos.data.preferences，库名 wb_widget，三个键：
 *   snapshot(string)   —— 最后一次**通过校验**的整包快照（协议信封的 JSON）
 *   savedAt(number)    —— 落盘时刻（Unix 毫秒）。卡片不显示相对时间，只用于排查
 *   formIds(string[])  —— 桌面上已添加的卡片实例 id，用于批量刷新
 *
 * 两条不许违反的规矩（协议 §8）：
 *   ① **不许**把快照写进页面的 localStorage。原生读不到 WebView 的存储，
 *      而且那样会造出「第二真相源」——两个地方各说一套，无处对齐。
 *   ② 落盘存的是 WidgetSnapshot 归一化后的版本，不是页面原始字符串。
 *      卡片因此永远不会读到非法字段，容错逻辑只剩「文件不存在」这一种。
 */
import { preferences } from '@kit.ArkData';
import { formBindingData, formProvider } from '@kit.FormKit';
import { common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { EMPTY_FORM_DATA, Envelope, parseSnapshot, serializeEnvelope } from './WidgetSnapshot';

/** 库名。改它等于让所有老用户丢卡片数据 */
const STORE_NAME: string = 'wb_widget';
const KEY_SNAPSHOT: string = 'snapshot';
const KEY_SAVED_AT: string = 'savedAt';
const KEY_FORM_IDS: string = 'formIds';

/**
 * 快照的读写门面。全部 static：UIAbility 与 FormExtensionAbility 各有一份进程内单例，
 * 通过同一个 preferences 文件对齐。
 */
export class WidgetStore {
  private static instance: preferences.Preferences | null = null;

  /** 拿到 preferences 实例（进程内缓存）。失败时抛出去，由调用方决定怎么降级 */
  private static async open(ctx: common.Context): Promise<preferences.Preferences> {
    if (WidgetStore.instance !== null) {
      return WidgetStore.instance;
    }
    const store = await preferences.getPreferences(ctx, STORE_NAME);
    WidgetStore.instance = store;
    return store;
  }

  /**
   * 落盘 + 刷新所有卡片。
   *
   * 页面推一次快照就走这里：先写盘（成功了才算这次推送有效），再逐张 updateForm。
   * 单张卡刷新失败不影响其它卡，也不回滚已落盘的数据。
   */
  static async persist(ctx: common.Context, env: Envelope): Promise<void> {
    const raw = serializeEnvelope(env);
    const store = await WidgetStore.open(ctx);
    await store.put(KEY_SNAPSHOT, raw);
    await store.put(KEY_SAVED_AT, Date.now());
    await store.flush();
    await WidgetStore.refreshAllForms(ctx, raw);
  }

  /** 读原始快照字符串。读不到（首次安装 / 换机）返回 '{}'，卡片会显示「打开 App 刷新」 */
  static async readRaw(ctx: common.Context): Promise<string> {
    try {
      const store = await WidgetStore.open(ctx);
      const value = await store.get(KEY_SNAPSHOT, EMPTY_FORM_DATA);
      if (typeof value === 'string') {
        const raw = value as string;
        return raw.length === 0 ? EMPTY_FORM_DATA : raw;
      }
      return EMPTY_FORM_DATA;
    } catch (e) {
      console.warn('[WBWidget] readRaw failed');
      return EMPTY_FORM_DATA;
    }
  }

  /** 读并解析。落盘内容本来就合法，这里再校验一次是为了挡住手动改文件 / 跨版本残留 */
  static async readEnvelope(ctx: common.Context): Promise<Envelope | null> {
    const raw = await WidgetStore.readRaw(ctx);
    return parseSnapshot(raw);
  }

  /** 落盘时刻（Unix 毫秒）；读不到返回 0 */
  static async readSavedAt(ctx: common.Context): Promise<number> {
    try {
      const store = await WidgetStore.open(ctx);
      const value = await store.get(KEY_SAVED_AT, 0);
      if (typeof value === 'number') {
        return value as number;
      }
      return 0;
    } catch (e) {
      return 0;
    }
  }

  /** 桌面上已添加的卡片实例 id */
  static async listFormIds(ctx: common.Context): Promise<Array<string>> {
    const ids: Array<string> = new Array<string>();
    try {
      const store = await WidgetStore.open(ctx);
      const empty: Array<string> = new Array<string>();
      const value = await store.get(KEY_FORM_IDS, empty);
      if (Array.isArray(value)) {
        const arr = value as Array<string>;
        for (let i = 0; i < arr.length; i++) {
          const one = arr[i];
          if (typeof one === 'string' && one.length > 0) {
            ids.push(one);
          }
        }
      }
    } catch (e) {
      console.warn('[WBWidget] listFormIds failed');
    }
    return ids;
  }

  private static async writeFormIds(ctx: common.Context, ids: Array<string>): Promise<void> {
    try {
      const store = await WidgetStore.open(ctx);
      await store.put(KEY_FORM_IDS, ids);
      await store.flush();
    } catch (e) {
      console.warn('[WBWidget] writeFormIds failed');
    }
  }

  /**
   * 新卡片被添加到桌面：记住 formId，并立刻把最新快照推给它。
   *
   * 注意这必须由 EntryFormAbility.onAddForm 异步调用 —— onAddForm 只能同步 return，
   * 拿不到 await 的机会（见 EntryFormAbility 里的注释）。
   *
   * @return 最新快照原文，调用方可以缓存起来给下一张卡片用
   */
  static async registerForm(ctx: common.Context, formId: string): Promise<string> {
    const raw = await WidgetStore.readRaw(ctx);
    if (formId.length > 0) {
      const ids = await WidgetStore.listFormIds(ctx);
      if (ids.indexOf(formId) < 0) {
        ids.push(formId);
        await WidgetStore.writeFormIds(ctx, ids);
      }
      await WidgetStore.refreshForm(formId, raw);
    }
    return raw;
  }

  /** 卡片被从桌面移除：忘了它，否则 updateForm 会一直对着一具尸体失败 */
  static async unregisterForm(ctx: common.Context, formId: string): Promise<void> {
    if (formId.length === 0) {
      return;
    }
    try {
      const ids = await WidgetStore.listFormIds(ctx);
      const kept: Array<string> = new Array<string>();
      for (let i = 0; i < ids.length; i++) {
        if (ids[i] !== formId) {
          kept.push(ids[i]);
        }
      }
      if (kept.length !== ids.length) {
        await WidgetStore.writeFormIds(ctx, kept);
      }
    } catch (e) {
      console.warn('[WBWidget] unregisterForm failed');
    }
  }

  /** 定时刷新（form_config.json 的 scheduledUpdateTime 到点）时，把盘上的快照重推一次 */
  static async pushToForm(ctx: common.Context, formId: string): Promise<string> {
    const raw = await WidgetStore.readRaw(ctx);
    await WidgetStore.refreshForm(formId, raw);
    return raw;
  }

  /** 批量刷新：逐张 await，避免同一进程里并发打 Launcher */
  static async refreshAllForms(ctx: common.Context, raw: string): Promise<void> {
    const ids = await WidgetStore.listFormIds(ctx);
    for (let i = 0; i < ids.length; i++) {
      await WidgetStore.refreshForm(ids[i], raw);
    }
  }

  /**
   * 刷新单张卡。
   *
   * 载荷约定（与 EntryFormAbility.onAddForm 完全一致）：
   *   createFormBindingData({ formData: '<整包快照 JSON>' })
   * 卡片侧用 @LocalStorageProp('formData') 接这个字符串，自己再 parse 一次。
   * 之所以只传一个 JSON 字符串而不是拆成 N 个字段：卡片有四种、字段随时加，
   * 字符串是唯一不需要在两端同步字段表的形式（也正是协议 §2 的选择）。
   */
  static async refreshForm(formId: string, raw: string): Promise<void> {
    if (formId.length === 0) {
      return;
    }
    try {
      const payload: Record<string, string> = { 'formData': raw };
      const data = formBindingData.createFormBindingData(payload);
      await formProvider.updateForm(formId, data);
    } catch (e) {
      const err = e as BusinessError;
      console.warn('[WBWidget] updateForm failed: ' + formId + ' code=' + String(err.code));
    }
  }
}
