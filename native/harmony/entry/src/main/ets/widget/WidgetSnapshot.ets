/**
 * 桌面卡片快照协议 —— 鸿蒙侧实现（协议版本 v1）
 *
 * 唯一真相：docs/ARCH-Widget-Bridge.md。改这里的任何一条前先读那份文档，
 * 以及与 Android 壳（native/android/.../WidgetSnapshot.kt + WidgetCard.kt）的对齐关系：
 * 两端对**同一份输入**必须得出**同一个结论**（收 / 不收、过期 / 不过期），
 * 否则同一个页面的同一个 bug 会在两个平台上表现成两种故障。
 *
 * 本文件只做四件事，全部是纯函数，不碰 IO、不碰 UI：
 *   ① 把页面推来的 JSON 解析成强类型信封（parseSnapshot）
 *   ② 判断快照相对「本机今天」的新鲜度（freshness）
 *   ③ 按协议第五节把倒计时折算成「还剩几天」，最多翻一跳（countdownView）
 *   ④ 提供与日期相关的纯计算（daysBetween / localToday / parseDateParts）
 *
 * 一条铁律：**禁止任何「+1 年」式的日期推算**。2/29 在平年会溢出成 3/1，
 * 而页面已经把「每年的折算、2/29 平年退 2/28」全部算完了，原生只许做纯 Y/M/D 相减。
 */

/** 本机支持的最高协议版本。v 大于此值 → 整包忽略，保留上一次成功的快照（协议 §6） */
export const SUPPORTED_VERSION: number = 1;

/** 软上限 2KB（协议 §7）。超出只记日志，不拒收 */
export const SOFT_LIMIT_BYTES: number = 2048;

/** 硬上限 8KB（协议 §7）。超出直接拒收 */
export const HARD_LIMIT_BYTES: number = 8192;

/** 名称类字段统一截断 24 字符（协议 §4、§9.4） */
export const NAME_LIMIT: number = 24;

/** 超过这么多天没更新 → 四卡统一降级（协议 §6） */
export const STALE_DAYS: number = 7;

/** 卡片收不到有效快照时的占位 payload */
export const EMPTY_FORM_DATA: string = '{}';

/** 倒计时彻底过期时的文案（协议 §5，逐字） */
export const TEXT_EXPIRED_COUNTDOWN: string = '已过期 · 打开 App 刷新';

/** 整包过期时的统一文案（协议 §6，逐字） */
export const TEXT_STALE_CARD: string = '数据已过期 · 打开 App 刷新';

/** 解析不出来 / 从来没有过快照时的兜底文案 */
export const TEXT_OPEN_APP: string = '暂无数据 · 打开 App 同步一次';

/** 新鲜度枚举。用 string 常量而不是字面量联合类型，规避 ArkTS 各版本对字面量类型的差异 */
export const FRESH_OK: string = 'ok';
export const FRESH_DATED: string = 'dated';
export const FRESH_STALE: string = 'stale';

/** 作息三态 + none（协议 §4.3） */
export const ROUTINE_RUNNING: string = 'running';
export const ROUTINE_UPCOMING: string = 'upcoming';
export const ROUTINE_DONE: string = 'done';
export const ROUTINE_NONE: string = 'none';

/** 倒计时重复规则（协议 §4.4） */
export const REPEAT_YEARLY: string = '每年';
export const REPEAT_ONCE: string = '不重复';

// ============================================================================
// 一、数据结构
// ============================================================================

/** 记账卡的「余额最高的账户」（协议 §4.1 topAcct） */
export interface TopAcct {
  name: string;
  tail: string;
  balance: number;
}

/** 记账-极简（协议 §4.1）。金额一律**整数分** */
export interface Billing {
  month: string;
  monthOut: number;
  monthIn: number;
  todayOut: number;
  todayIn: number;
  balance: number;
  accounts: number;
  topAcct: TopAcct | null;
}

/** 今日（协议 §4.2） */
export interface TodayStat {
  actions: number;
  habitsDone: number;
  habitsTotal: number;
  tasksDone: number;
  tasksTotal: number;
  due3: number;
}

/**
 * 作息时段（协议 §4.3）。current 与 next 同构。
 * inMin：只有 next 有；current 身上恒为 -1（协议里是「没有这个字段」）。
 * start/end 允许为空 —— 没填时间的时段不参与「进行中」判定。
 */
export interface RoutineSlot {
  title: string;
  start: string;
  end: string;
  date: string;
  plan: string;
  habit: string;
  checked: boolean;
  inMin: number;
}

/** 作息（协议 §4.3）。state 取值见 ROUTINE_* 常量 */
export interface Routine {
  state: string;
  current: RoutineSlot | null;
  next: RoutineSlot | null;
}

/** 倒计时（协议 §4.4）。原生只认两个绝对日期，不做任何规则推算 */
export interface Countdown {
  name: string;
  diff: number;
  nextDate: string;
  repeat: string;
  after: string | null;
  originDate: string;
}

/** 信封（协议 §3） */
export interface Envelope {
  v: number;
  generatedAt: number;
  date: string;
  time: string;
  billing: Billing | null;
  today: TodayStat | null;
  routine: Routine | null;
  countdown: Countdown | null;
}

/** 倒计时的视图结果（协议 §5 的产物） */
export interface CountdownView {
  /** 还剩多少天；可为负（过期态） */
  d: number;
  /** 已格式化好的中文文案 */
  text: string;
  /** 连 after 都已经过去了 → 需要用户打开 App 刷新 */
  expired: boolean;
  /** 生效的目标日期（可能已经从 nextDate 翻到 after）。多出这一个字段只为卡片显示日期用 */
  date: string;
}

/** 拆好的年/月/日 */
export interface DateParts {
  y: number;
  m: number;
  d: number;
}

/** 单卡存在时必须齐全的数字字段。缺一个就整包拒收（协议 §6「必填缺失」） */
const BILLING_NUMERIC: Array<string> = [
  'monthOut', 'monthIn', 'todayOut', 'todayIn', 'balance', 'accounts'
];
const TODAY_NUMERIC: Array<string> = [
  'actions', 'habitsDone', 'habitsTotal', 'tasksDone', 'tasksTotal', 'due3'
];

// ============================================================================
// 二、解析与校验
// ============================================================================

/**
 * 把页面推来的字符串解析成信封。
 *
 * 返回 null 的五种情形（协议 §6，一律「整包忽略，保留上一次成功的快照」）：
 *   ① 体积超过 8KB 硬上限
 *   ② JSON 解析失败 / 根节点不是对象
 *   ③ v 不是整数，或大于本机支持的版本
 *   ④ 信封必填（generatedAt / date / time）缺失或不合法
 *   ⑤ **某张卡存在但结构坏了**（不是对象、缺必填字段、日期不合法）
 *
 * 关于 ⑤ 的分界：协议 §3 说「单卡算炸 → 该卡 null，其余三卡正常」，那是**页面侧**的兜底；
 * 页面发来的 null 我们照收（该卡显示空态）。但如果一张卡存在却缺字段，说明页面侧契约
 * 本身被破坏了 —— 这时把半截数字画到卡上（比如「本月支出 ¥0.00」）比不更新更糟，
 * 所以整包拒收、保留上一包好数据。这一条与 Android 壳（WidgetSnapshot.kt）完全一致。
 *
 * @param raw 页面 JSON.stringify 出来的整包快照
 * @return 校验并归一化后的信封；不合法则为 null
 */
export function parseSnapshot(raw: string): Envelope | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw !== 'string' || raw.length === 0) {
    return null;
  }
  if (utf8ByteLength(raw) > HARD_LIMIT_BYTES) {
    console.warn('[WBWidget] snapshot rejected: over hard limit');
    return null;
  }

  let parsed: Object;
  try {
    parsed = JSON.parse(raw) as Object;
  } catch (e) {
    console.warn('[WBWidget] snapshot rejected: not json');
    return null;
  }

  const root = asRecord(parsed);
  if (root === null) {
    console.warn('[WBWidget] snapshot rejected: root is not object');
    return null;
  }

  // v：必须是**整数**且不超过本机支持版本。
  //   1.5 / "1" / true 一律不合法（不能四舍五入蒙混过去）。
  //   v < 1 的历史包按 v=1 处理（协议 §6：加字段不改 v，旧包一定能读），
  //   v > SUPPORTED_VERSION 则整包忽略 —— 宁可显示旧数据，也不要猜新字段的含义。
  const v = readVersion(root);
  if (v === null) {
    console.warn('[WBWidget] snapshot rejected: version not integer');
    return null;
  }
  if (v > SUPPORTED_VERSION) {
    console.warn('[WBWidget] snapshot rejected: version ' + String(v) + ' > ' + String(SUPPORTED_VERSION));
    return null;
  }

  const generatedAt = readRequiredNumber(root, 'generatedAt');
  if (generatedAt === null) {
    return null;
  }

  const date = readRequiredText(root, 'date');
  if (date === null || parseDateParts(date) === null) {
    console.warn('[WBWidget] snapshot rejected: bad date');
    return null;
  }

  // time 只要求「非空字符串」：卡片不显示它，校验格式只会带来误拒的风险
  const time = readRequiredText(root, 'time');
  if (time === null) {
    return null;
  }

  if (!validateCards(root)) {
    console.warn('[WBWidget] snapshot rejected: malformed card');
    return null;
  }

  const env: Envelope = {
    v: v < 1 ? 1 : v,
    generatedAt: generatedAt,
    date: date,
    time: time,
    billing: parseBilling(root),
    today: parseToday(root),
    routine: parseRoutine(root),
    countdown: parseCountdown(root)
  };
  return env;
}

/** 把校验过的信封序列化回落盘用的字符串。落盘存的是「归一化后」的版本，卡片读到的一定合法 */
export function serializeEnvelope(env: Envelope): string {
  try {
    return JSON.stringify(env);
  } catch (e) {
    return EMPTY_FORM_DATA;
  }
}

/**
 * 单卡结构校验。卡缺失或为 null 都是合法的（页面侧算炸时会发 null）；
 * 卡存在就必须是完整对象。
 */
function validateCards(root: Record<string, Object>): boolean {
  // billing：month 必填非空，六个金额/户数字段齐全
  const billing = root['billing'];
  if (isPresent(billing)) {
    const obj = asRecord(billing);
    if (obj === null) {
      return false;
    }
    if (readRequiredText(obj, 'month') === null) {
      return false;
    }
    if (!hasNumbers(obj, BILLING_NUMERIC)) {
      return false;
    }
    // topAcct 是纯展示字段，结构不全当「没有主账户」，不连坐整包
  }

  // today：六个数字字段齐全
  const today = root['today'];
  if (isPresent(today)) {
    const obj = asRecord(today);
    if (obj === null) {
      return false;
    }
    if (!hasNumbers(obj, TODAY_NUMERIC)) {
      return false;
    }
  }

  // routine：state 走软解析（不认识的枚举降级成 none），current / next 若存在必须是对象
  const routine = root['routine'];
  if (isPresent(routine)) {
    const obj = asRecord(routine);
    if (obj === null) {
      return false;
    }
    const current = obj['current'];
    if (isPresent(current) && asRecord(current) === null) {
      return false;
    }
    const next = obj['next'];
    if (isPresent(next) && asRecord(next) === null) {
      return false;
    }
  }

  // countdown：nextDate 必填且是合法日期；after 若存在也必须是合法日期
  const countdown = root['countdown'];
  if (isPresent(countdown)) {
    const obj = asRecord(countdown);
    if (obj === null) {
      return false;
    }
    const nextDate = readRequiredText(obj, 'nextDate');
    if (nextDate === null || parseDateParts(nextDate) === null) {
      return false;
    }
    const after = obj['after'];
    if (isPresent(after)) {
      if (typeof after !== 'string') {
        return false;
      }
      if (parseDateParts(after as string) === null) {
        return false;
      }
    }
  }

  return true;
}

function parseBilling(root: Record<string, Object>): Billing | null {
  const obj = asRecord(root['billing']);
  if (obj === null) {
    return null;
  }
  const out: Billing = {
    month: readStr(obj, 'month', '', 7),
    monthOut: readInt(obj, 'monthOut', 0),
    monthIn: readInt(obj, 'monthIn', 0),
    todayOut: readInt(obj, 'todayOut', 0),
    todayIn: readInt(obj, 'todayIn', 0),
    balance: readInt(obj, 'balance', 0),
    accounts: readInt(obj, 'accounts', 0),
    topAcct: parseTopAcct(obj['topAcct'])
  };
  return out;
}

function parseTopAcct(value: Object | undefined): TopAcct | null {
  const obj = asRecord(value);
  if (obj === null) {
    return null;
  }
  const out: TopAcct = {
    name: readStr(obj, 'name', '', NAME_LIMIT),
    tail: readStr(obj, 'tail', '', 4),
    balance: readInt(obj, 'balance', 0)
  };
  return out;
}

function parseToday(root: Record<string, Object>): TodayStat | null {
  const obj = asRecord(root['today']);
  if (obj === null) {
    return null;
  }
  const out: TodayStat = {
    actions: readInt(obj, 'actions', 0),
    habitsDone: readInt(obj, 'habitsDone', 0),
    habitsTotal: readInt(obj, 'habitsTotal', 0),
    tasksDone: readInt(obj, 'tasksDone', 0),
    tasksTotal: readInt(obj, 'tasksTotal', 0),
    due3: readInt(obj, 'due3', 0)
  };
  return out;
}

function parseRoutine(root: Record<string, Object>): Routine | null {
  const obj = asRecord(root['routine']);
  if (obj === null) {
    return null;
  }
  // 不认识的 state 降级成 none，而不是整包丢弃：作息卡显示「今天没有安排」
  // 比四张卡一起消失损失更小。与 Android 的 RoutineState.fromRaw 一致。
  let state = readStr(obj, 'state', '', 16);
  if (state !== ROUTINE_RUNNING && state !== ROUTINE_UPCOMING && state !== ROUTINE_DONE &&
    state !== ROUTINE_NONE) {
    state = ROUTINE_NONE;
  }
  const current = parseRoutineSlot(obj['current']);
  const next = parseRoutineSlot(obj['next']);
  // 自愈：声明 running 却没有 current 是自相矛盾的，降到 upcoming 而不是硬渲染一个空标题
  if (state === ROUTINE_RUNNING && current === null) {
    state = ROUTINE_UPCOMING;
  }
  const out: Routine = {
    state: state,
    current: current,
    next: next
  };
  return out;
}

function parseRoutineSlot(value: Object | undefined): RoutineSlot | null {
  const obj = asRecord(value);
  if (obj === null) {
    return null;
  }
  const out: RoutineSlot = {
    title: readStr(obj, 'title', '', NAME_LIMIT),
    start: readStr(obj, 'start', '', 5),
    end: readStr(obj, 'end', '', 5),
    date: readStr(obj, 'date', '', 10),
    plan: readStr(obj, 'plan', '', NAME_LIMIT),
    habit: readStr(obj, 'habit', '', NAME_LIMIT),
    checked: readBool(obj, 'checked', false),
    inMin: readInt(obj, 'inMin', -1)
  };
  return out;
}

function parseCountdown(root: Record<string, Object>): Countdown | null {
  const obj = asRecord(root['countdown']);
  if (obj === null) {
    return null;
  }
  // validateCards 已经保证 nextDate / after 合法，这里直接取值
  const nextDate = readStr(obj, 'nextDate', '', 10);
  const after = readStr(obj, 'after', '', 10);
  const out: Countdown = {
    name: readStr(obj, 'name', '', NAME_LIMIT),
    diff: readInt(obj, 'diff', 0),
    nextDate: nextDate,
    repeat: readStr(obj, 'repeat', '', 8),
    after: after.length === 0 ? null : after,
    originDate: readStr(obj, 'originDate', '', 10)
  };
  return out;
}

// ============================================================================
// 三、新鲜度（协议 §6）
// ============================================================================

/**
 * 判断快照相对本机今天的新鲜度。
 *
 * - date === 本机今天            → ok（全量正常）
 * - date 比本机今天**过去** 1~7 天 → dated（金额加「截至 X」角标、routine.current 置空、倒计时重算）
 * - date 比本机今天过去超过 7 天   → stale（四卡统一显示「数据已过期 · 打开 App 刷新」）
 * - date 在**未来**（页面时钟超前）→ dated，不判 stale：
 *     时钟错乱时宁可显示「截至 X」也不要吓唬用户说数据全过期了。
 *     与 Android 壳 WidgetLogic.card 的 `staleDays > MAX_STALE_DAYS` 判定一致（有符号，不取绝对值）。
 *
 * @param env 已解析的信封
 * @param todayStr 本机今天，YYYY-MM-DD
 * @return FRESH_OK / FRESH_DATED / FRESH_STALE
 */
export function freshness(env: Envelope, todayStr: string): string {
  const gap = daysBetween(env.date, todayStr);
  if (gap === 0) {
    return FRESH_OK;
  }
  if (gap > STALE_DAYS) {
    return FRESH_STALE;
  }
  return FRESH_DATED;
}

// ============================================================================
// 四、倒计时跨零点（协议 §5 —— 本协议最关键的一条）
// ============================================================================

/**
 * 按协议第五节把倒计时折算成「还剩几天」。
 *
 * 允许且**只允许**翻一跳：
 *   d = daysBetween(本机今天, nextDate)
 *   d < 0 且 after 非空  →  用 after 重算一次
 *   仍 < 0               →  expired = true，文案「已过期 · 打开 App 刷新」，不再递减
 *
 * 连续两次过期 = 快照过期，由 freshness() 的 stale 降级接管（协议 §5 禁令 ③）。
 *
 * @param env 已解析的信封
 * @param todayStr 本机今天，YYYY-MM-DD
 * @return 天数 / 文案 / 是否过期 / 生效日期
 */
export function countdownView(env: Envelope, todayStr: string): CountdownView {
  const cd = env.countdown;
  if (cd === null) {
    const empty: CountdownView = { d: 0, text: '', expired: false, date: '' };
    return empty;
  }

  let target = cd.nextDate;
  let d = daysBetween(todayStr, target);

  // 唯一允许的一跳：nextDate → after
  if (d < 0 && cd.after !== null && cd.after.length > 0) {
    target = cd.after;
    d = daysBetween(todayStr, target);
  }

  if (d < 0) {
    const expired: CountdownView = {
      d: d,
      text: TEXT_EXPIRED_COUNTDOWN,
      expired: true,
      date: target
    };
    return expired;
  }

  const view: CountdownView = {
    d: d,
    text: d === 0 ? '就是今天' : ('还有 ' + String(d) + ' 天'),
    expired: false,
    date: target
  };
  return view;
}

// ============================================================================
// 五、日期纯计算
// ============================================================================

/**
 * 两个 YYYY-MM-DD 相差多少天（to - from，正数表示 to 在未来）。
 *
 * 实现：各自按 Date.UTC(y, m-1, d) 取毫秒再除 86400000 取整。
 * **必须走 UTC**：本地时区相减会被夏令时偷走一小时，闰年边界上直接差一天。
 *
 * @param fromDate 起点，YYYY-MM-DD
 * @param toDate 终点，YYYY-MM-DD
 * @return 天数差；任一日期非法则返回 0
 */
export function daysBetween(fromDate: string, toDate: string): number {
  const from = parseDateParts(fromDate);
  const to = parseDateParts(toDate);
  if (from === null || to === null) {
    return 0;
  }
  const msFrom = Date.UTC(from.y, from.m - 1, from.d);
  const msTo = Date.UTC(to.y, to.m - 1, to.d);
  return Math.round((msTo - msFrom) / 86400000);
}

/**
 * 本机今天，YYYY-MM-DD。
 * 卡片渲染时**必须**现取一次，而不是用快照里的 date ——
 * 跨零点后卡片还在桌上，只有现取才能让倒计时自己走一格。
 */
export function localToday(): string {
  const now = new Date();
  return String(now.getFullYear()) + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
}

/** 两位补零。不用 padStart，避开各版本 String 扩展的差异 */
export function pad2(n: number): string {
  const v = Math.floor(Math.abs(n));
  return v < 10 ? ('0' + String(v)) : String(v);
}

/**
 * 拆 YYYY-MM-DD。刻意不用正则、不用 new Date(str)：
 * 前者受 ArkTS 正则实现差异影响，后者会按 UTC 解析字符串而在东八区偏移一天。
 *
 * **必须校验「这一天真的存在」**：只判 d<=31 时 `2026-02-30` 会被当成合法日期，
 * 而 `Date.UTC(2026, 1, 30)` 会静默滚到 3 月 2 日 —— 一个不存在的日期被算成一个
 * 「差 2 天」的正确答案，这才是最难查的那种错。与 Android 用 LocalDate.parse 的严格解析对齐。
 *
 * 注意：这里不做任何「2/29 平年退 2/28」的折算，那是页面侧 cdTargetOf 的职责；
 * 平年里拿到 2/29 一律判非法（→ 整包拒收），绝不替页面猜。
 *
 * @param s 待解析字符串
 * @return 年月日；非法则 null
 */
export function parseDateParts(s: string): DateParts | null {
  if (typeof s !== 'string' || s.length !== 10) {
    return null;
  }
  if (s.charAt(4) !== '-' || s.charAt(7) !== '-') {
    return null;
  }
  const y = parseDigits(s.substring(0, 4));
  const m = parseDigits(s.substring(5, 7));
  const d = parseDigits(s.substring(8, 10));
  if (y <= 0 || m < 1 || m > 12 || d < 1) {
    return null;
  }
  if (d > daysInMonth(y, m)) {
    return null;
  }
  return { y: y, m: m, d: d };
}

/** 某年某月有几天（只用于校验，不参与任何日期推算） */
function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
    return leap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

/**
 * 深链页 id 白名单：只允许 [a-z]+ 且长度 1~16。
 * 这个 id 会被拼进 runJavaScript 的字符串里，不白名单就是一条注入通道。
 * 现有页 id（home / action / checkin / focus / task / habit / routine / level / report /
 * review / countdown / quality / achieve / ending / library / knowledge / qa / content /
 * media / settings / billing）全部命中。
 */
export function isValidPageId(id: string): boolean {
  if (typeof id !== 'string') {
    return false;
  }
  if (id.length === 0 || id.length > 16) {
    return false;
  }
  for (let i = 0; i < id.length; i++) {
    const c = id.charCodeAt(i);
    if (c < 0x61 || c > 0x7A) {
      return false;
    }
  }
  return true;
}

/** 协议 §7 的体积限制按 UTF-8 字节算，不是字符数（中文一个字 3 字节）。与 Android 的 toByteArray(UTF_8).size 一致 */
export function utf8ByteLength(s: string): number {
  let bytes = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) {
      bytes += 1;
    } else if (c < 0x800) {
      bytes += 2;
    } else if (c >= 0xD800 && c <= 0xDBFF) {
      // 代理对：一个字符 4 字节
      bytes += 4;
      i++;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

// ============================================================================
// 六、内部小工具
// ============================================================================

/** 键存在且不是 null */
function isPresent(value: Object | undefined): boolean {
  return value !== undefined && value !== null;
}

/** 把 JSON.parse 出来的任意值收敛成 Record；数组与基本类型一律视为非法（协议 §7 禁用数组） */
function asRecord(value: Object | undefined): Record<string, Object> | null {
  if (!isPresent(value)) {
    return null;
  }
  const raw = value as Object;
  if (typeof raw !== 'object') {
    return null;
  }
  if (Array.isArray(raw)) {
    return null;
  }
  return raw as Record<string, Object>;
}

/** 一组键是否都存在且是有限数字 */
function hasNumbers(obj: Record<string, Object>, keys: Array<string>): boolean {
  for (let i = 0; i < keys.length; i++) {
    const raw: Object | undefined = obj[keys[i]];
    if (typeof raw !== 'number') {
      return false;
    }
    const n = raw as number;
    if (!Number.isFinite(n)) {
      return false;
    }
  }
  return true;
}

/** v 必须是整数（1.5 / "1" / true 都不合法） */
function readVersion(obj: Record<string, Object>): number | null {
  const raw: Object | undefined = obj['v'];
  if (typeof raw !== 'number') {
    return null;
  }
  const n = raw as number;
  if (!Number.isFinite(n)) {
    return null;
  }
  if (n !== Math.floor(n)) {
    return null;
  }
  return n;
}

/** 必填数字：缺失 / 非数字 / 非有限值都算缺失 */
function readRequiredNumber(obj: Record<string, Object>, key: string): number | null {
  const raw: Object | undefined = obj[key];
  if (typeof raw !== 'number') {
    return null;
  }
  const n = raw as number;
  if (!Number.isFinite(n)) {
    return null;
  }
  return n;
}

/** 必填字符串：缺失 / null / 空串 / 非字符串都算缺失 */
function readRequiredText(obj: Record<string, Object>, key: string): string | null {
  const raw: Object | undefined = obj[key];
  if (typeof raw !== 'string') {
    return null;
  }
  const s = raw as string;
  return s.length === 0 ? null : s;
}

function readInt(obj: Record<string, Object>, key: string, def: number): number {
  const raw: Object | undefined = obj[key];
  if (typeof raw !== 'number') {
    return def;
  }
  const n = raw as number;
  if (!Number.isFinite(n)) {
    return def;
  }
  return Math.round(n);
}

function readStr(obj: Record<string, Object>, key: string, def: string, limit: number): string {
  const raw: Object | undefined = obj[key];
  if (typeof raw !== 'string') {
    return def;
  }
  let s = raw as string;
  if (limit > 0 && s.length > limit) {
    s = s.substring(0, limit);
  }
  return s;
}

function readBool(obj: Record<string, Object>, key: string, def: boolean): boolean {
  const raw: Object | undefined = obj[key];
  if (typeof raw !== 'boolean') {
    return def;
  }
  return raw as boolean;
}

/** 只接受 ASCII 数字；遇到别的字符返回 -1（而不是 NaN，避免污染后续比较） */
function parseDigits(s: string): number {
  if (s.length === 0) {
    return -1;
  }
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 48 || c > 57) {
      return -1;
    }
    n = n * 10 + (c - 48);
  }
  return n;
}
