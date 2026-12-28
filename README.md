# 浮光語（Luminous Orb Gemini Chat）

一個以純前端打造的繁體中文互動式網站：結合漂浮呼吸的光球動畫、串流對話視窗，以及可自由編輯的對話提示詞範本，並直接連線至使用者自行提供的 Google Gemini API。

## 功能特色

- **互動式漂浮光球（`orb.js`）**：使用高解析度 HTML5 Canvas 繪製柔和光暈、內部流動光絲與周圍微塵。光球會隨滑鼠微幅磁吸、點擊產生擴散漣漪，並根據 **待機／思考中／串流回覆／錯誤** 呈現不同節奏與亮度；收到串流文字時也會同步脈動。
- **直連使用者 Gemini API（`gemini.js`）**：
  - 純瀏覽器端發送請求，金鑰不會經過任何第三方伺服器。
  - 支援選擇儲存位置：`localStorage`（記住於本瀏覽器）、`sessionStorage`（僅本次分頁）或僅保留於記憶體中。
  - 支援 **測試連線並自動載入可用模型**（預設使用 `gemini-helium`，亦可切換其他模型或自訂模型代碼）。
  - 支援即時 SSE 串流回覆與手動停止產生。
- **完整對話提示詞範本系統（`templates.js`）**：
  - 內建 5 組繁體中文範本（溫柔光球夥伴、知識探索導師、創意腦力激盪、程式開發顧問、翻譯與文字潤飾）。
  - 可自訂 **範本名稱、簡短說明、光球色系、系統指令（System Instruction）、使用者訊息包裝範本（支援 `{{message}}` 佔位符）與創意溫度（Temperature）**。
  - 支援即時套用預覽、新增、複製、刪除、重設預設範本，以及 JSON 匯出／匯入。
- **良好繁體中文體驗**：完整相容注音／倉頡等輸入法組字（組字期間按 `Enter` 不會誤送訊息）、安全 Markdown 渲染與程式碼區塊一鍵複製、對話紀錄匯出。

## 使用方式

本專案為零建置的靜態網頁，無須安裝任何套件。

### 本地預覽

```bash
python3 -m http.server 8080
```

接著在瀏覽器開啟 `http://localhost:8080`，點擊右上角鑰匙圖示輸入您從 [Google AI Studio](https://aistudio.google.com/apikey) 取得的 Gemini API 金鑰即可開始對話。

### 部署至 GitHub Pages

1. 將此儲存庫推送至 GitHub。
2. 前往儲存庫 **Settings → Pages**。
3. Source 選擇 `Deploy from a branch`，分支選 `main`、資料夾選 `/ (root)` 後儲存。

## 隱私說明

- 您的 API 金鑰與對話紀錄僅儲存在您自己的瀏覽器中，由前端直接呼叫 Google 官方 `generativelanguage.googleapis.com` 端點。
- 若使用公用電腦，建議將「金鑰儲存方式」改為「不儲存，關閉網頁即清除」或使用完畢後點擊「清除已儲存的 API 金鑰」。
