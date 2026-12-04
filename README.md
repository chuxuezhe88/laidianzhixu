# 鏉ョ偣绉╁簭 路 宸ヤ綔鐢熸椿鍙?
> 鍗曟枃浠朵釜浜哄伐浣滃彴锛氫换鍔?/ 琛屽姩 / 涔犳儻 / 涓撴敞 / 鍏冲崱 / 鎴愬氨 / 鍥句功棣?/ 鐭ヨ瘑搴?/ 闂瓟搴?/ 鍐呭鍒涗綔锛?> 鏁版嵁鍏ㄥ湪鏈湴锛?*涓嶄緷璧栦换浣曞悗绔篃鑳界敤**銆?
![鏉ョ偣绉╁簭 路 浠〃鐩榏(docs/assets/v1322-readme.png)

褰撳墠鍏紑鐗堟湰锛?*v132**銆倂132.2 宸茶繘鍏ュ彂甯冨€欓€夛紝寰呯敤鎴风瀛楀悗鎵?tag銆?
## 鐜板湪鏄粈涔堢姸鎬?
| 绔?| 鐘舵€?|
|---|---|
| **Windows 妗岄潰鐗?* | **v132 宸插彂甯?*锛泇132.2 涓哄彂甯冨€欓€?|
| **Android** | v130 / v131.1 / v132 宸插彂甯?APK锛泇132.2 涓哄彂甯冨€欓€?|
| **HarmonyOS** | **浠呬繚鐣欐簮鐮?*锛涙湭鏋勫缓銆佹湭楠屾敹銆佹湭鍙戝竷 |

- 19 涓〉闈?/ 23 涓暟鎹泦 / 63 涓鍥撅紱93 鐗囨簮鐮佺函鎷兼帴鎴愪竴浠?HTML锛堢害 658 KB锛?- 妗岄潰鐗堬細Tauri 2 + WebView2锛屽畨瑁呭寘 NSIS锛堢害 1.4 MB锛屾枃浠跺悕甯︾増鏈級锛岃嚜绛惧悕璇佷功锛堟湁鏁堟湡鍒?2029-11-22锛?- 鏁版嵁锛歚%APPDATA%\com.xiren.worklife\data.json`锛屽師瀛愬啓 + 姣忔棩蹇収锛堜繚鐣?14 浠斤級+ 鍧忔暟鎹仮澶嶆€?- 浜戝悓姝ワ細鍙€夛紝**榛樿鍏抽棴**锛涘叕寮€婧愮爜涓嶅寘鍚綔鑰呬簯閰嶇疆锛岄儴缃茶€呴渶鑷濉啓锛堢涓夋柟 SDK 璁稿彲鐘舵€佽 `NOTICE`锛?- 鏇存柊妫€鏌ワ細璁剧疆 鈫?鍏充簬锛堟墜鍔紝鎴栨瘡 24h 闈欓粯锛涘彧鎻愮ず锛屼笉鑷姩瀹夎锛?
> Windows 鏂囦欢鐗堟湰涓?NSIS 瀹夎鍖呭悕鐢?`package.json` 娉ㄥ叆锛氭枃浠剁増鏈?`132.2.0` 鈫?搴旂敤鍐?`v132`锛堝悓涓€ major锛夈€?
## 蹇€熷紑濮?
### 鐩存帴杩愯椤甸潰

鐢?Chrome / Edge 鎵撳紑浠撳簱鏍圭殑 `宸ヤ綔鐢熸椿鍙?html` 鍗冲彲锛堟暟鎹瓨 localStorage锛夈€?
### 浠庢簮鐮佹瀯寤轰笌鏍￠獙

```bash
node tools/build.mjs          # 鎸?src/manifest.json 鎷艰浜х墿锛堝洓浠介€愬瓧鑺備竴鑷达級
node tools/build.mjs --check  # 鍙牎楠岋紝涓嶆敼鏂囦欢
node tools/gate.mjs           # 蹇€熼棬绂侊紙54 姝ワ紝绾?2鈥? 鍒嗛挓锛?node tools/gate.mjs --full    # 鍔?16 濂楄涓哄洖褰?+ 鍙樺紓鎬诲璁?```

### 鍙戝竷 Windows 瀹夎鍖?
```bash
node tools/release.mjs        # 棰勬 鈫?鏋勫缓 鈫?闂ㄧ 鈫?鎵撳寘 鈫?绛惧悕 鈫?瀹夎 鈫?楠岀 鈫?CDP 鍐掔儫
node tools/release.mjs --dry-run   # 鍙墦鍗拌鍒掞紝闆跺壇浣滅敤
```

鍓嶇疆锛歂ode 鈮?18銆丷ust 宸ュ叿閾俱€乀auri CLI锛坄npx @tauri-apps/cli@2`锛夈€乄indows SDK 鐨?`signtool.exe`銆?鍙戝竷缁嗚妭涓庡け璐ユā寮忚 `docs/release.md`銆?
## 鐩綍缁撴瀯

```
src/               婧愮爜鍒嗙墖锛?3 鐗囷紝鐢?manifest 鎷艰锛涗笉鏄ā鍧楋紝鏄函鎷兼帴锛?tools/             鏋勫缓 / 闂ㄧ / 鍙戝竷 / 鏂█闂搁棬 / 濂戠害妫€鏌?_qa/               鏂█涓庤涓哄浠讹紙data.js銆乿*_*.js銆佸彉寮傦級
test/              绾嚱鏁板崟娴嬶紙node:test锛?native/windows/    Tauri 2 妗岄潰澹筹紙Rust + WebView2锛?native/android/    Android 澹筹紙v130 / v131.1 / v132 宸插彂甯冿紱v132.2 鍊欓€夛級
native/harmony/    楦胯挋澹筹紙浠呮簮鐮佷繚鐣欙紝鏈瀯寤?鏈獙鏀?鏈彂甯冿級
宸ヤ綔鐢熸椿鍙?html     浜х墿锛堢敱 src 鐢熸垚锛屾案涓嶆墜鏀癸級
docs/              鏋舵瀯 / 娴嬭瘯 / 鍙戝竷 / 璺嚎涓庝笓棰樻枃妗?```

## 鏂囨。绱㈠紩

| 鏂囨。 | 鍐呭 |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | 鍗曟枃浠舵灦鏋勩€佺墖鍗曘€佹暟鎹ā鍨嬨€佸彉鏇翠綔涓氳绋?|
| [`docs/testing.md`](docs/testing.md) | 涓夊眰娴嬭瘯銆佹柇瑷€闂搁棬銆侀棬绂佹楠ゃ€佸彉寮備綋绯?|
| [`docs/release.md`](docs/release.md) | 鐗堟湰鍗忚銆佸彂甯冩祦绋嬨€佺鍚嶃€佹暟鎹綅缃笌鐗堟湰璇佹嵁 |
| [`docs/roadmap.md`](docs/roadmap.md) | 妗岄潰 v1 瀹屾垚瀹氫箟銆佸緟鍔炪€佺Щ鍔ㄧ deferred銆丟itHub 涓婄嚎娓呭崟 |
| [`docs/鍙樺紓濂椾欢浣撶郴.md`](docs/鍙樺紓濂椾欢浣撶郴.md) | 鍙樺紓娴嬭瘯涓撻锛坱esting.md 鐨勫睍寮€锛?|
| [`docs/骞村害缁存姢娓呭崟.md`](docs/骞村害缁存姢娓呭崟.md) | 鏃ュ父/骞村害缁存姢鍔ㄤ綔 |
| [`docs/鎵嬫満绔紑鍙戞枃妗?md`](docs/鎵嬫満绔紑鍙戞枃妗?md) | 鎵嬫満绔煩闃碉紙鐢?`_qa/mobile_matrix.js` 鐢熸垚锛屼笉鎵嬫敼锛?|
| [`docs/寮€鍙戞枃妗?md`](docs/寮€鍙戞枃妗?md) | 鏃у叆鍙ｏ紝宸叉媶鍒嗕负涓婇潰鍥涗唤锛屼繚鐣欒烦杞?|

## 杈撳叆 / 杈撳嚭绀轰緥

### 杈撳叆

鍦ㄤ换鍔￠〉鏂板缓涓€鏉′换鍔★紝渚嬪锛?
```text
鏍囬锛氭暣鐞嗘湰鍛ㄥ鐩?鐘舵€侊細寰呭紑濮?鎴鏃ワ細2026-12-05
```

涔熷彲浠ュ湪銆屽揩閫熸柊澧炪€嶉噷杈撳叆涓€鏉¤鍔ㄦ垨绗旇銆傝緭鍏ュ彧鍐欐湰鍦版暟鎹紝涓嶄細鑷姩涓婁紶銆?
### 杈撳嚭

鍦ㄣ€屾暟鎹笌璁剧疆 鈫?鏁版嵁涓庡浠姐€嶇偣銆屽鍑?JSON銆嶏紝寰楀埌缁熶竴鍖呰锛?
```json
{
  "format": "laidian",
  "exportVersion": 1,
  "appVersion": "v131",
  "schemaVersion": 7,
  "exportedAt": "2026-12-02T00:00:00.000Z",
  "data": {
    "version": 7,
    "settings": { "name": "鏉ョ偣绉╁簭" },
    "dev": {
      "tasks": [
        { "id": "example-1", "title": "鏁寸悊鏈懆澶嶇洏", "status": "寰呭紑濮?, "due": "2026-12-05" }
      ]
    }
  }
}
```

閲嶆柊瀵煎叆鏃讹紝閫夋嫨杩欎釜 JSON锛屽厛鐪嬨€屽鍏ラ瑙堛€嶇殑鏉℃暟鍙樺寲锛屽啀纭瀵煎叆銆俙exportVersion` 鏄枃浠跺寘瑁呯増鏈紝`schemaVersion` 鏄暟鎹粨鏋勭増鏈紝涓よ€呬笉瑕佹贩鐢ㄣ€?
## 鏁版嵁涓庨殣绉?
- 鏁版嵁榛樿钀藉湪 `%APPDATA%\com.xiren.worklife\data.json`锛涘悓鐩綍 `data.bak.json` 涓?`backups/` 鏄嚜鍔ㄥ浠?- **鏄庢枃瀛樺偍**锛氭病鏈夊姞瀵嗐€佹病鏈夊簲鐢ㄩ攣銆傛晱鎰熸暟鎹鑷璇勪及椋庨櫓锛坄docs/roadmap.md` P2锛?- 浜戝悓姝ユ槸鍙€夊姛鑳斤細鍏紑婧愮爜涓殑 `CLOUD_CFG` 榛樿鐣欑┖锛?*榛樿鍏抽棴**锛涢儴缃茶€呴渶鑷濉啓
- 鏈粨搴撻噰鐢?MIT 璁稿彲璇侊紝瑙?`LICENSE`

## 鍙備笌涓庡畨鍏?
- 瀹夊叏闂锛歔SECURITY.md](SECURITY.md)
- 闅愮璇存槑锛歔PRIVACY.md](PRIVACY.md)
- 璐＄尞鎸囧崡锛歔CONTRIBUTING.md](CONTRIBUTING.md)
- 绗笁鏂圭粍浠讹細[NOTICE](NOTICE)

## 鎵嬫満绔鏄?
Android / HarmonyOS 澹炽€佹闈㈠皬缁勪欢鍗忚涓庣浉鍏虫祴璇曚粛淇濈暀鍦ㄤ粨搴撱€倂130銆乿131.1 涓?v132 宸插彂甯?Android 鐗堟湰锛泇132.2 涓哄彂甯冨€欓€夛紝寰呯瀛楀悗鍙戝竷锛汬armonyOS **鍙湁婧愮爜淇濈暀锛屾湭鍙戝竷**銆?