/**
 * 卡片视图模型：把「协议信封」翻译成「四行字」。
 *
 * 为什么要多这一层：
 *   四张卡的**容错规则完全相同**（解析失败 / 整包过期 / 单卡缺失 / 日期不是今天），
 *   差别只在文案。规则写在四个 .ets 里，早晚会漂成一四种行为；所以把它们收在这里，
 *   卡片页只负责把 CardVM 画成 Text。
 *
 * 这里落地了协议的两条关键处置：
 *   · §6 过期降级   → freshness() 判定为 stale 时四卡统一吐 TEXT_STALE_CARD
 *   · §6 日期漂移   → freshness() 判定为 dated 时金额加「截至 X」角标、routine.current 置空
 */
import {
  CountdownView,
  FRESH_DATED,
  FRESH_STALE,
  NAME_LIMIT,
  REPEAT_YEARLY,
  ROUTINE_DONE,
  ROUTINE_RUNNING,
  ROUTINE_UPCOMING,
  RoutineSlot,
  TEXT_EXPIRED_COUNTDOWN,
  TEXT_OPEN_APP,
  TEXT_STALE_CARD,
  countdownView,
  freshness,
  localToday,
  pad2,
  parseSnapshot
} from './WidgetSnapshot';

// ---- 视觉常量 ----------------------------------------------------------------
// 深色实色底：PRD H-F14 要求玻璃效果不支持时必须实色，不允许透明叠字。
// 卡片不跟随系统深浅色，与 App 本体「固定深色」保持一致（PRD H-F08）。
export const CARD_BG: string = '#191919';
export const CARD_RADIUS: number = 16;
export const CARD_PADDING: number = 12;

export const COLOR_TITLE: string = '#99FFFFFF';
export const COLOR_MAIN: string = '#F2FFFFFF';
export const COLOR_FOOT: string = '#66FFFFFF';

export const FONT_TITLE: number = 14;
export const FONT_MAIN: number = 20;
export const FONT_FOOT: number = 10;

// ---- 视图模型 ----------------------------------------------------------------

/** 一张卡最终要显示的四行字。卡片页不做任何判断，只负责画 */
export interface CardVM {
  /** 第 1 行：14fp 次要色，卡片身份 + 状态 */
  title: string;
  /** 第 2 行：20fp 主色，唯一的强调（数字或时段名） */
  main: string;
  /** 第 3 行：10fp 脚注 */
  line2: string;
  /** 第 4 行：10fp 脚注 */
  line3: string;
  /** 是否处于过期/异常态（卡片据此整体降低不透明度） */
  stale: boolean;
}

/** 记账-极简 */
export function buildBillingVM(raw: string): CardVM {
  const title = '记账';
  try {
    const env = parseSnapshot(raw);
    if (env === null) {
      return fallbackVM(title);
    }
    const today = localToday();
    const state = freshness(env, today);
    if (state === FRESH_STALE) {
      return staleVM(title);
    }
    const billing = env.billing;
    if (billing === null) {
      return emptyVM(title, '本期没有账本数据');
    }
    const dated = state === FRESH_DATED;
    const vm: CardVM = {
      // 跨天时不标月份：标题里的 month 是快照那个月，line3 又写「截至 M-D」，
      // 并排会出现「记账 · 2026-10 …… 截至 11-03」这种自相矛盾的信息。
      title: dated ? title : monthTitle(title, billing.month),
      main: '支出 ' + money(billing.monthOut),
      line2: '余额 ' + money(billing.balance) + ' · 收入 ' + money(billing.monthIn),
      // 日期漂移时**不能**再标「今日支出」：todayOut 是页面那天的今天，
      // 本机今天早就不是那一天了，标成今日是假话。改标截至日期。
      line3: dated
        ? badgeOf(env.date)
        : ('今日支出 ' + money(billing.todayOut) + ' · ' + String(billing.accounts) + ' 个账户'),
      stale: false
    };
    return vm;
  } catch (e) {
    return fallbackVM(title);
  }
}

/** 今日 */
export function buildTodayVM(raw: string): CardVM {
  const title = '今日';
  try {
    const env = parseSnapshot(raw);
    if (env === null) {
      return fallbackVM(title);
    }
    const today = localToday();
    const state = freshness(env, today);
    if (state === FRESH_STALE) {
      return staleVM(title);
    }
    const todayStat = env.today;
    if (todayStat === null) {
      return emptyVM(title, '今天没有要处理的事');
    }
    const dated = state === FRESH_DATED;
    const vm: CardVM = {
      title: title,
      main: String(todayStat.actions) + ' 项行动',
      line2: '习惯 ' + String(todayStat.habitsDone) + '/' + String(todayStat.habitsTotal) +
        ' · 任务 ' + String(todayStat.tasksDone) + '/' + String(todayStat.tasksTotal),
      // due3 是「页面那天起 3 天内」，日期漂移后口径已经不成立，只留角标
      line3: dated ? badgeOf(env.date) : ('3 天内到期 ' + String(todayStat.due3) + ' 条'),
      stale: false
    };
    return vm;
  } catch (e) {
    return fallbackVM(title);
  }
}

/** 作息 */
export function buildRoutineVM(raw: string): CardVM {
  const title = '作息';
  try {
    const env = parseSnapshot(raw);
    if (env === null) {
      return fallbackVM(title);
    }
    const today = localToday();
    const state = freshness(env, today);
    if (state === FRESH_STALE) {
      return staleVM(title);
    }
    const routine = env.routine;
    if (routine === null) {
      return emptyVM(title, '今天没有安排');
    }
    const dated = state === FRESH_DATED;
    let routineState = routine.state;
    // 协议 §6：date ≠ 本机今天 → current 置空、running 按 upcoming 渲染。
    // 「进行中」是一个只在这一秒成立的断言，隔天还继续显示必然错。
    if (dated && routineState === ROUTINE_RUNNING) {
      routineState = ROUTINE_UPCOMING;
    }
    const current: RoutineSlot | null = dated ? null : routine.current;
    const next: RoutineSlot | null = routine.next;

    if (routineState === ROUTINE_RUNNING && current !== null) {
      const vm: CardVM = {
        title: '作息 · 进行中',
        main: slotTitle(current),
        line2: slotRange(current),
        line3: slotHabitLine(current),
        stale: false
      };
      return vm;
    }

    if (routineState === ROUTINE_RUNNING || routineState === ROUTINE_UPCOMING) {
      if (next === null) {
        return emptyVM('作息 · 待开始', '接下来没有排时段');
      }
      // next.inMin 是「相对**页面**那个 now」算出来的分钟数。快照一旦跨天，它就整体偏小，
      // 继续显示「还有 5 分钟」比不显示更糟。dated 态一律换成「截至 X」。
      let foot = '';
      if (dated) {
        foot = badgeOf(env.date);
      } else if (next.inMin >= 0) {
        foot = '还有 ' + fmtMinutes(next.inMin);
      }
      const vm: CardVM = {
        title: '作息 · 待开始',
        main: slotTitle(next),
        line2: slotRange(next),
        line3: foot,
        stale: false
      };
      return vm;
    }

    if (routineState === ROUTINE_DONE) {
      if (next === null) {
        return emptyVM('作息 · 已完成', '今天的时段都过完了');
      }
      const vm: CardVM = {
        title: '作息 · 已完成',
        main: slotTitle(next),
        line2: shortDate(next.date) + ' ' + slotRange(next),
        line3: dated ? '' : (next.inMin >= 0 ? ('还有 ' + fmtMinutes(next.inMin)) : ''),
        stale: false
      };
      return vm;
    }

    // ROUTINE_NONE：今天没有适用的作息表
    const vm: CardVM = {
      title: title,
      main: next !== null ? slotTitle(next) : '今天没有安排',
      line2: next !== null ? (shortDate(next.date) + ' ' + slotRange(next)) : '',
      line3: dated ? badgeOf(env.date) : '',
      stale: false
    };
    return vm;
  } catch (e) {
    return fallbackVM(title);
  }
}

/** 倒计时（跨零点只翻一跳，实现见 WidgetSnapshot.countdownView） */
export function buildCountdownVM(raw: string): CardVM {
  const title = '倒计时';
  try {
    const env = parseSnapshot(raw);
    if (env === null) {
      return fallbackVM(title);
    }
    const today = localToday();
    const state = freshness(env, today);
    if (state === FRESH_STALE) {
      return staleVM(title);
    }
    const countdown = env.countdown;
    if (countdown === null) {
      const vm: CardVM = {
        title: title,
        main: '未设置纪念日',
        line2: '在「倒数纪念日」里添加',
        line3: '',
        stale: false
      };
      return vm;
    }
    const dated = state === FRESH_DATED;
    const view: CountdownView = countdownView(env, today);
    // 标题用纪念日的名字而不是「倒计时」三个字：名字比品类有用得多。
    // 与 Android 壳 WidgetLogic.titleOf 的处理一致。
    const headTitle = countdown.name.length > 0 ? truncate(countdown.name) : '倒计时';
    const repeatText = countdown.repeat === REPEAT_YEARLY ? ' · 每年' : '';

    if (view.expired) {
      // 连 after 都已经过去了：快照过期，不再递减（协议 §5 禁令 ③）
      const vm: CardVM = {
        title: headTitle,
        main: TEXT_EXPIRED_COUNTDOWN,
        line2: '',
        line3: dated ? badgeOf(env.date) : '',
        stale: true
      };
      return vm;
    }

    // 天数只可能来自 countdownView（本机今天 ↔ 绝对日期的纯 Y/M/D 差），不复用 diff
    const vm: CardVM = {
      title: headTitle,
      main: view.text,
      line2: view.date + repeatText,
      line3: dated ? badgeOf(env.date) : '',
      stale: false
    };
    return vm;
  } catch (e) {
    return fallbackVM(title);
  }
}

// ---- 共用小工具 --------------------------------------------------------------

/**
 * 金额显示。协议规定金额一律整数分、且**不带任何格式化字符串**（§9.5），
 * 所以「元」和「¥」在这里、也就是原生侧决定。
 * 用整数取余而不是 toFixed(2)：后者有浮点舍入的坑，且 1768/100 在二进制里不精确。
 */
export function money(fen: number): string {
  const negative = fen < 0;
  const abs = Math.abs(Math.round(fen));
  const yuan = Math.floor(abs / 100);
  const cent = abs % 100;
  return (negative ? '-¥' : '¥') + groupThousands(yuan) + '.' + pad2(cent);
}

/** 三位分组，让「-¥1,234.56」比「-¥1234.56」好读 */
function groupThousands(n: number): string {
  const s = String(Math.floor(Math.abs(n)));
  if (s.length <= 3) {
    return s;
  }
  let out = '';
  let count = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    out = s.charAt(i) + out;
    count++;
    if (count % 3 === 0 && i > 0) {
      out = ',' + out;
    }
  }
  return out;
}

/** 分钟数 → 人话。next.inMin 可能是跨天的大数（比如明天早上 8 点 = 600+） */
export function fmtMinutes(min: number): string {
  if (min <= 0) {
    return '不到 1 分钟';
  }
  if (min < 60) {
    return String(min) + ' 分钟';
  }
  const hours = Math.floor(min / 60);
  const mins = min % 60;
  if (hours < 24) {
    return mins === 0 ? (String(hours) + ' 小时') : (String(hours) + ' 小时 ' + String(mins) + ' 分');
  }
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return String(days) + ' 天 ' + String(restHours) + ' 小时';
}

/** YYYY-MM-DD → MM-DD。卡片宽度有限，年份没有信息量 */
export function shortDate(date: string): string {
  if (typeof date !== 'string' || date.length !== 10) {
    return '';
  }
  return date.substring(5);
}

/** 「截至 X」角标（协议 §6：date ≠ 本机今天时金额要带这个标） */
export function badgeOf(snapshotDate: string): string {
  return '截至 ' + shortDate(snapshotDate);
}

function monthTitle(base: string, month: string): string {
  if (typeof month === 'string' && month.length === 7) {
    return base + ' · ' + month;
  }
  return base;
}

function slotTitle(slot: RoutineSlot): string {
  return slot.title.length > 0 ? truncate(slot.title) : '（未命名时段）';
}

function slotRange(slot: RoutineSlot): string {
  if (slot.start.length > 0 && slot.end.length > 0) {
    return slot.start + '-' + slot.end + (slot.plan.length > 0 ? (' · ' + slot.plan) : '');
  }
  if (slot.start.length > 0) {
    return slot.start + (slot.plan.length > 0 ? (' · ' + slot.plan) : '');
  }
  return slot.plan.length > 0 ? slot.plan : '未设时间';
}

function slotHabitLine(slot: RoutineSlot): string {
  if (slot.habit.length === 0) {
    return '';
  }
  return (slot.checked ? '已打卡 · ' : '待打卡 · ') + truncate(slot.habit);
}

function truncate(s: string): string {
  if (typeof s !== 'string') {
    return '';
  }
  return s.length > NAME_LIMIT ? s.substring(0, NAME_LIMIT) : s;
}

/** 解析失败 / 还没有快照：能做的只有请用户打开 App */
function fallbackVM(title: string): CardVM {
  const vm: CardVM = {
    title: title,
    main: TEXT_OPEN_APP,
    line2: '',
    line3: '',
    stale: true
  };
  return vm;
}

/** 整包过期（协议 §6） */
function staleVM(title: string): CardVM {
  const vm: CardVM = {
    title: title,
    main: TEXT_STALE_CARD,
    line2: '',
    line3: '',
    stale: true
  };
  return vm;
}

/** 结构合法但没有内容（比如今天没排作息） */
function emptyVM(title: string, main: string): CardVM {
  const vm: CardVM = {
    title: title,
    main: main,
    line2: '',
    line3: '',
    stale: false
  };
  return vm;
}
