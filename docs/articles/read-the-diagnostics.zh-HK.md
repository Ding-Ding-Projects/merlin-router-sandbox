---
title: 讀懂診斷訊息
summary: 每一個診斷代碼、它代表的層級、觸發的確切條件，以及看到它時應該改什麼。
group: safety
category: 診斷
order: 5
updated: 2026-11-30
lang: zh-HK
translationOf: read-diagnostics.md
---

# 讀懂診斷訊息

診斷清單是沙盒對「韌體會怎樣處理目前設定」的判斷，用平白的句子寫出來。每次讀取頁面時都會重新
計算。它不是歷史記錄，也不是道德上的勸告：每一項都指出一個具體狀態和該狀態的後果。除了改掉背後
的設定，沒有辦法把某一項關掉。

清單出現在三個地方：**Overview**（總覽，完整清單）、套用預覽（如果套用會出現什麼），以及
**Wireless**（無線）頁面上每張無線電卡片（只顯示該無線電的無線警告）。

## 層級如何變成健康狀態

`healthSummary` 會依層級計數：

| 條件 | 健康狀態 | 顯示位置 |
| --- | --- | --- |
| 至少一個錯誤 | broken（損壞） | 總覽的紅色標籤，Rescue 出現紅色數字 |
| 沒有錯誤，至少一個警告 | attention（需注意） | 琥珀色標籤 |
| 只有資訊，或完全沒有 | healthy（健康） | 綠色標籤 |

資訊層級的項目永遠不會改變健康狀態。關掉 UPnP 不是故障，沙盒也不會假裝它是。

## 完整代碼清單

### 錯誤

**`dhcp-pool-outside-subnet`**
DHCP 池的起始或結束位址不在 `lan_ipaddr` 與 `lan_netmask` 定義的子網路內。訊息會同時列出兩個值，
例如「The DHCP pool 192.168.50.2-192.168.50.254 is outside 10.0.50.0/24, so clients get no
address.」。請把 `dhcp_start` 與 `dhcp_end` 改成新子網路內的位址，或把子網路改回去。

**`router-ip-in-pool`**
路由器位址落在 DHCP 池之內。訊息是「The router address 192.168.50.1 sits inside the DHCP pool,
so the router can hand its own address to a client.」。把池的起點移到路由器位址之上，或把路由器
移到池之外。

**`wan-fields-missing`**
所選的 WAN 模式缺少必要鍵。訊息會準確列出，例如「Static IP needs wan0_ipaddr, wan0_netmask,
wan0_gateway before it can come up.」。這同時會讓總覽顯示互聯網中斷，因為 `internet` 要求 WAN
已啟用且沒有缺少欄位。

### 警告

**`wifi-<無線電>`**
每個無線電的每項無線警告各一筆。`derive.mjs` 會產生五種：

- 頻道不在該頻段支援的清單內，例如 2.4 GHz 使用頻道 40。
- 頻道寬度超出頻段頂端，例如 5 GHz 由頻道 149 起用 160 MHz。
- 加密網絡的密碼少於八個字元。
- 開放網絡（`auth_mode_x` 為 0 或 1）：「anyone nearby can join it」。
- 2.4 GHz 使用 40 MHz，會佔用大部分頻段並拖慢鄰居。

**`wifi-guest-not-isolated-<無線電>`**
某個訪客網絡已啟用，而 `wl<無線電>.<插槽>_ap_isolate` 沒有設定，訪客可以到達主網絡。這正是
新增訪客按鈕建立的狀態，因為韌體本身的預設就是沒有隔離。

**`channel-duplicate`**
引擎把已啟用且使用固定頻道的無線電，按頻段標籤加上頻道分組，兩者都相同時才會警告。訊息會是
「Two radios use 5G:36.」。四個內建無線電的標籤分別是 `2.4G`、`5G`、`5G-2`、`6G`，所以任兩個都
不可能共用同一個鍵，這個警告在目前版本不會觸發。把兩個 5 GHz 無線電都設為頻道 36 不會產生任何
診斷。這是檢查與它想捕捉的重疊之間的實際落差，已在功能狀態頁面列為未建成。自動頻道（0）同樣會
跳過，因為沙盒無法知道無線電最後會選哪一個。

**`dmz-open`**
`dmz_ipaddr` 被設為 `0.0.0.0` 以外的值。「DMZ points at 192.168.50.120: every unsolicited
inbound port goes to that device.」這是警告而不是錯誤，因為它雖然暴露，卻是合法設定。

**`wan-admin`**
`misc_http_x` 為 `1`，管理頁面會從互聯網回答。訊息會指出 `http_wanport` 的埠號。沙盒不會真的
開放任何埠，只是報告韌體會暴露什麼。

### 資訊

**`upnp-off`**：`upnp_enable_x` 不是 `1`。遊戲和通話應用無法自行開啟埠。

**`ssh-on`**：`enable_sshd` 被設為 `0` 以外的值。訊息會補上重點：「The sandbox does not open a
real SSH port.」

**`tz-missing`**：`time_zone` 為空或不存在。「No time zone is set, so schedules run on UTC.」

## 正確的閱讀次序

同時出現多項時，先修錯誤。一個錯誤通常解釋了兩三個警告：池在子網路之外也會令裝置離線，接著令埠
測試回報無法到達。先修好、再重讀、然後判斷剩下的項目。

一個實例。你把 LAN 移到 `10.0.50.1`，卻把池留在 `192.168.50.2` 至 `192.168.50.254`。你會得到
一個錯誤 `dhcp-pool-outside-subnet`，全家離線。修好池、套用、錯誤消失。互聯網標籤從頭到尾都是
綠色，因為 WAN 狀態與 LAN 狀態互相獨立。這種獨立性是模型真實的性質，值得記住：LAN 壞掉不會看起
像上行鏈路壞掉。

## 診斷不是什麼

- 不是日誌。系統不會附加記錄，清單只描述現在。
- 不是對你所有值的作文檢查。它只涵蓋引擎有建模的條件。一個完全合法但不明智的設定，例如只有一個
  位址的池，不會產生任何項目。
- 不是韌體自己的訊息。代碼是沙盒為韌體會執行的條件所取的名字，句子由引擎撰寫，不是從路由器抄來。
- 對硬體並不全面。頻道清單是法規區域的模型，不是實際讀數。

## 清單從哪裡產生

`server/engine/derive.mjs` 的 `collectDiagnostics` 接收推導出的 LAN、WAN、無線電與防火牆，回傳
陣列。`deriveAll` 會呼叫它，而 `deriveAll` 在每次讀取沙盒狀態、每次預覽與每次套用時都會執行。
這就是清單永遠是最新的原因，也是把它開在另一個分頁幾乎沒有成本的原因。
