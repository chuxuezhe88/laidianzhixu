/**
 * 今日卡片（4×2）
 *
 * 内容：待做行动数 / 习惯打卡进度 / 任务完成进度 / 3 天内到期条数。
 * 全部是页面推来的**已算好的整数**，卡片不再做任何统计 —— 原生拿不到 data，
 * 一旦开始「猜」，猜出来的数就必然和 App 里看到的不是同一个。
 */
import {
  CardVM,
  CARD_BG,
  CARD_PADDING,
  CARD_RADIUS,
  COLOR_FOOT,
  COLOR_MAIN,
  COLOR_TITLE,
  FONT_FOOT,
  FONT_MAIN,
  FONT_TITLE,
  buildTodayVM
} from '../WidgetViewModel';

@Entry
@Component
struct TodayCard {
  @LocalStorageProp('formData') @Watch('onFormDataChanged') formData: string = '{}';
  @State vm: CardVM = { title: '今日', main: '打开 App 刷新', line2: '', line3: '', stale: true };

  aboutToAppear(): void {
    this.vm = buildTodayVM(this.formData);
  }

  onFormDataChanged(): void {
    this.vm = buildTodayVM(this.formData);
  }

  build() {
    Column() {
      Text(this.vm.title)
        .fontSize(FONT_TITLE)
        .fontColor(COLOR_TITLE)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width('100%')

      Text(this.vm.main)
        .fontSize(FONT_MAIN)
        .fontColor(COLOR_MAIN)
        .fontWeight(FontWeight.Medium)
        .maxLines(2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width('100%')
        .margin({ top: 4 })

      Blank()

      Text(this.vm.line2)
        .fontSize(FONT_FOOT)
        .fontColor(COLOR_FOOT)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width('100%')

      Text(this.vm.line3)
        .fontSize(FONT_FOOT)
        .fontColor(COLOR_FOOT)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width('100%')
        .margin({ top: 2 })
    }
    .width('100%')
    .height('100%')
    .padding(CARD_PADDING)
    .borderRadius(CARD_RADIUS)
    .backgroundColor(CARD_BG)
    .alignItems(HorizontalAlign.Start)
  }
}
