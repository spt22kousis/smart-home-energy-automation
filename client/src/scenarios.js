export const SCENARIOS = [
  {
    key: 'A',
    shortLabel: '情境 A：回家尖峰',
    title: '情境 A：回家尖峰（R3 優先排序、降載、R2 警告、R4 恢復）',
    givenSummary:
      '重置後開啟 D5 洗衣機（500W）、D6 電動車充電器（3000W）→ 目前用電 3700W（74%）、不在家、25°C、無警告。',
    steps: [
      {
        id: 'A-1',
        label: '觸發回家 (E1)',
        action: { type: 'arrive' },
        expected:
          '依優先順序處理 D2 → D3 → D4：D6 延後（DELAYED），D2 開啟、D3 開啟、D4 降載（REDUCED 700W）；總用電 4900W（98%），出現黃色高用電警告橫幅與 WARNING 紀錄。',
      },
      {
        id: 'A-2',
        label: '關閉 D2 微波爐',
        action: { type: 'deviceOff', deviceCode: 'D2' },
        expected:
          '總用電降至 3400W（68%），高用電警告解除（INFO）；R4 檢查 D4（恢復後 4200W > 4000W）與 D6（恢復後 6400W > 4000W）皆跳過維持原狀。',
      },
      {
        id: 'A-3',
        label: '觸發離家 (E2)',
        action: { type: 'leave' },
        expected:
          '一般與可降載裝置（D3、D4）關閉，降至 700W；R4 恢復 D6（恢復後 3700W ≤ 4000W）→ D6 開啟，最終用電 3700W（74%）。',
      },
    ],
  },
  {
    key: 'B',
    shortLabel: '情境 B：高溫保護',
    title: '情境 B：高功率電器與高溫保護（同級釋放量比較、≥35°C 保護與拒絕）',
    givenSummary:
      '重置後開啟 D3 客廳冷氣（2000W）、D4 臥室冷氣（1500W）→ 目前用電 3700W（74%）、不在家、25°C。',
    steps: [
      {
        id: 'B-1',
        label: '開啟 D2 微波爐',
        action: { type: 'deviceOn', deviceCode: 'D2' },
        expected:
          '候選為 D3（可釋放 1000W）與 D4（可釋放 800W），同級選釋放多者 → D3 降載（REDUCED 1000W），D2 開啟；總用電 4200W（84%），出現高用電警告。',
      },
      {
        id: 'B-2',
        label: '關閉 D2 微波爐',
        action: { type: 'deviceOff', deviceCode: 'D2' },
        expected:
          '先降至 2700W；R4 恢復 D3 → 開啟中（ON）；最終 3700W（74%），高用電警告解除（INFO）。',
      },
      {
        id: 'B-3',
        label: '室外溫度設為 36°C',
        action: { type: 'setTemp', tempC: 36 },
        expected:
          '高溫保護啟用（≥35°C）；因目前不在家不會自動開冷氣，且無降載冷氣可恢復，維持 3700W。',
      },
      {
        id: 'B-4',
        label: '再次開啟 D2 微波爐',
        action: { type: 'deviceOn', deviceCode: 'D2' },
        expected:
          '冷氣受高溫保護無法降載（可釋放 0W）→ 拒絕開啟（HTTP 200, outcome=REJECTED）；D2 維持關閉，其餘裝置不變，出現紅色 CRITICAL 通知。',
      },
    ],
  },
  {
    key: 'C',
    shortLabel: '情境 C：自動開冷氣',
    title: '情境 C：室外溫度自動開冷氣（門檻跨越邊緣觸發與在家條件）',
    givenSummary:
      '重置至初始狀態（容量 5000W、25°C、不在家、僅 D1 冰箱開啟，用電 200W）。',
    steps: [
      {
        id: 'C-1',
        label: '室外溫度設為 30°C',
        action: { type: 'setTemp', tempC: 30 },
        expected: '目前不在家，溫控裝置（D3、D4）不會自動開啟，維持 200W。',
      },
      {
        id: 'C-2',
        label: '室外溫度設回 25°C',
        action: { type: 'setTemp', tempC: 25 },
        expected: '室外溫度回到 25°C，狀態不變，維持 200W。',
      },
      {
        id: 'C-3',
        label: '觸發回家 (E1)',
        action: { type: 'arrive' },
        expected:
          '在家=true；D2 開啟（1700W）、D3 開啟（3700W）、D4 剩餘 1300W → 降載（REDUCED 700W），共 4400W（88%，高用電警告）。',
      },
      {
        id: 'C-4',
        label: '關閉 D2 微波爐',
        action: { type: 'deviceOff', deviceCode: 'D2' },
        expected:
          '先降至 2900W，R4 恢復 D4 為全功率開啟（ON 1500W），總用電 3700W（74%，高用電警告解除）。',
      },
      {
        id: 'C-5',
        label: '關閉 D3 客廳冷氣',
        action: { type: 'deviceOff', deviceCode: 'D3' },
        expected: 'D3 關閉，總用電降至 1700W。',
      },
      {
        id: 'C-6',
        label: '關閉 D4 臥室冷氣',
        action: { type: 'deviceOff', deviceCode: 'D4' },
        expected: 'D4 關閉，總用電降至 200W（目前在家且 25°C，兩台冷氣皆已關閉）。',
      },
      {
        id: 'C-7',
        label: '室外溫度設為 30°C',
        action: { type: 'setTemp', tempC: 30 },
        expected:
          '在家且由 <28°C 跨越至 ≥28°C → D3、D4 自動開啟為全功率 ON，總用電 3700W（74%）。',
      },
      {
        id: 'C-8',
        label: '手動關閉 D4 臥室冷氣',
        action: { type: 'deviceOff', deviceCode: 'D4' },
        expected: 'D4 關閉，總用電降至 2200W。',
      },
      {
        id: 'C-9',
        label: '室外溫度設為 33°C',
        action: { type: 'setTemp', tempC: 33 },
        expected: '溫度未再次跨越 28°C 門檻，D4 維持關閉（2200W）。',
      },
    ],
  },
  {
    key: 'D1',
    shortLabel: '情境 D-1：裝置故障',
    title: '情境 D-1：裝置故障與修復（E5 故障通知、R4 恢復、故障防呆）',
    givenSummary:
      '重置後依序開啟 D5、D6（3700W），再開啟 D3（D6 延後、D3 開啟）→ 目前 D1/D3/D5 開啟、D6 延後，用電 2700W（54%）。',
    steps: [
      {
        id: 'D1-1',
        label: '模擬 D3 客廳冷氣故障',
        action: { type: 'failDevice', deviceCode: 'D3' },
        expected:
          'D3 變為故障（FAILED, 0W）並出現紅色 CRITICAL 通知；用電降至 700W 後，R4 恢復 D6 → 開啟中（ON），最終 3700W（74%）。',
      },
      {
        id: 'D1-2',
        label: '嘗試開啟 D3 客廳冷氣',
        action: { type: 'deviceOn', deviceCode: 'D3' },
        expected: '回傳 HTTP 409 錯誤「裝置故障中」，狀態不變（3700W）。',
      },
      {
        id: 'D1-3',
        label: '修復 D3 客廳冷氣',
        action: { type: 'repairDevice', deviceCode: 'D3' },
        expected: 'D3 恢復為已關閉（OFF），不會自動開啟，維持 3700W。',
      },
    ],
  },
  {
    key: 'D2',
    shortLabel: '情境 D-2：容量下修',
    title: '情境 D-2：容量下修與超載校正（E6、R5 第一階段、輸入邊界、R4 恢復）',
    givenSummary:
      '重置後開啟 D3、D4、D5 → 總用電 4200W（84%），高用電警告啟用。',
    steps: [
      {
        id: 'D2-1',
        label: '將容量改為 3000W',
        action: { type: 'setCapacity', capacityW: 3000 },
        expected:
          '觸發 R5 第一階段：D5 延後（DELAYED → 3700W）、D3 降載（REDUCED 1000W → 2700W）後停止；目前 2700W / 3000W（90%），警告持續（未跨門檻無重複 WARNING）。',
      },
      {
        id: 'D2-2',
        label: '嘗試將容量改為 800W',
        action: { type: 'setCapacity', capacityW: 800 },
        expected: '容量低於 1000W 下限，回傳 HTTP 400 驗證錯誤，系統狀態不變。',
      },
      {
        id: 'D2-3',
        label: '將容量改回 5000W',
        action: { type: 'setCapacity', capacityW: 5000 },
        expected:
          '觸發 R4 恢復：D3 恢復為全功率 ON（3700W ≤ 4000W）；D5 恢復後為 4200W > 4000W 故維持 DELAYED；最終 3700W（74%），高用電警告解除（INFO）。',
      },
    ],
  },
];
