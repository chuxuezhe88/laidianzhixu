var DATE_F={task:'due',release:'planDate',
  // 【第八批】fitbody 已随「身体数据」子模块删除，DATE_F 不再登记该键。
  mplan:'planAt',mstat:'date',habit:'startDate',
  level:'targetDate',habitlog:'date',note:'createdAt',
  // 【行动·①】此前 DATE_F 无 action 键 → 行动完全无时间维度：判不了逾期、进不了时间线排序。
  // startDate 不进 DATE_F（DATE_F 语义是「唯一主日期」，行动的主日期是截止日）。
  action:'dueDate',
  // 【S1.3】补键：让整个收藏库有时间维度，「本月完成 2 个」「最近在读什么」才算得出来。
  // finishedAt 为主线（合并后统一叫「完成日」＝读完日 / 看完日）。
  collection:'finishedAt',
  // 【第二批·AI问答】提问日为主线日期（进 DATE_F 才能排序 / 判「本周新增」）
  qa:'createdAt',
  // 【第三批·复盘】日报 / 番茄钟以日期为主线（月报的 month 是「2026-10」非日期，故不进 DATE_F）
  // 【v71】纪念日的日子是主日期（noDue → 仅用于排序 / 日历落格，不判逾期）。
  //   ⚠️ 周报**刻意不登记**：week 是 '2026-W45' 不是日期，进 DATE_F 会让 cd()/parseDay 拿到非法串。
  // 【v85·五视图】补齐五个时间锚点，让主题/选题/素质/成就/结局也能出日历与时间线。
  //   topic.createdAt / achieve.unlockTime / ending.achievedAt 是**早已存在**的字段，只是没进 DATE_F；
  //   idea.createdAt 与 quality.startDate 是 v85 新增。全部 noDue —— 记录类日期不判逾期。
  topic:'createdAt',idea:'createdAt',quality:'startDate',achieve:'unlockTime',ending:'achievedAt',
  daily:'date',pomodoro:'date'};

