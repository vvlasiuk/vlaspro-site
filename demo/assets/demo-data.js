/* ==========================================================================
   Демо-дані для прототипів. Усе вигадане: назви контрагентів, номенклатура,
   ціни й документи не відповідають жодній реальній базі.
   Структура полів повторює довідники конфігурації BAS Бухгалтерія КОРП
   (Організації, Контрагенти, ДоговориКонтрагентів, Склади, Номенклатура,
   ТипиЦінНоменклатури, ПСТ_АдресаДоставки, ПСТ_Підрозділи).
   ========================================================================== */

window.DEMO = (function () {
  'use strict';

  /* --- Організації ----------------------------------------------------- */
  const organizations = [
    { id: 'org-1', name: 'ТОВ «МРТ»', edrpou: '31245678' },
    { id: 'org-2', name: 'ТОВ «МРТ-Логістик»', edrpou: '40981233' }
  ];

  /* --- Склади ---------------------------------------------------------- */
  const warehouses = [
    { id: 'wh-1', name: 'Склад готової продукції' },
    { id: 'wh-2', name: 'Основний склад' },
    { id: 'wh-3', name: 'Цех порізки' },
    { id: 'wh-4', name: 'Транзитний склад' }
  ];

  /* --- Типи цін -------------------------------------------------------- */
  const priceTypes = [
    { id: 'pt-1', name: 'Оптова',           k: 1 },
    { id: 'pt-2', name: 'Дистриб’юторська', k: 0.94 },
    { id: 'pt-3', name: 'Роздрібна',        k: 1.22 },
    { id: 'pt-4', name: 'Акційна',          k: 0.88 }
  ];

  /* --- Валюти ---------------------------------------------------------- */
  const currencies = [
    { id: 'cur-1', name: 'UAH', rate: 1 },
    { id: 'cur-2', name: 'EUR', rate: 48.2 },
    { id: 'cur-3', name: 'USD', rate: 41.6 }
  ];

  /* --- Підрозділи ------------------------------------------------------ */
  const departments = [
    { id: 'dep-1', name: 'Відділ збуту' },
    { id: 'dep-2', name: 'Регіональні продажі' },
    { id: 'dep-3', name: 'Мережева роздріб' }
  ];

  /* --- Користувачі та менеджери ---------------------------------------- */
  const users = [
    { id: 'usr-1', name: 'Коваленко О. П.' },
    { id: 'usr-2', name: 'Шевчук І. М.' },
    { id: 'usr-3', name: 'Гнатюк Т. В.' }
  ];

  const managers = [
    { id: 'man-1', name: 'Романюк А. С.' },
    { id: 'man-2', name: 'Левченко Д. О.' },
    { id: 'man-3', name: 'Бондар Н. І.' }
  ];

  /* --- Напрямки доставки ----------------------------------------------- */
  const directions = [
    { id: 'dir-1', name: 'Київ — центр' },
    { id: 'dir-2', name: 'Київська область' },
    { id: 'dir-3', name: 'Захід' },
    { id: 'dir-4', name: 'Південь' }
  ];

  /* --- Контрагенти, договори, адреси доставки -------------------------- */
  const partners = [
    {
      id: 'p-1', name: 'ТОВ «Фора-Трейд»', edrpou: '35712480', priceType: 'pt-2',
      contracts: [
        { id: 'c-1-1', name: 'Договір постачання № 112 від 03.02.2026', days: 14 },
        { id: 'c-1-2', name: 'Договір постачання № 112/1 від 11.09.2026', days: 21 }
      ],
      addresses: [
        { id: 'a-1-1', name: 'РЦ Бровари, вул. Київська, 316', dir: 'dir-2' },
        { id: 'a-1-2', name: 'Київ, вул. Богатирська, 11', dir: 'dir-1' }
      ]
    },
    {
      id: 'p-2', name: 'ПП «Сільпо-Захід»', edrpou: '38904126', priceType: 'pt-2',
      contracts: [{ id: 'c-2-1', name: 'Договір постачання № 47 від 15.01.2026', days: 30 }],
      addresses: [{ id: 'a-2-1', name: 'Львів, вул. Городоцька, 302', dir: 'dir-3' }]
    },
    {
      id: 'p-3', name: 'ТОВ «Делві Маркет»', edrpou: '41256903', priceType: 'pt-1',
      contracts: [{ id: 'c-3-1', name: 'Договір постачання № 203 від 22.04.2026', days: 7 }],
      addresses: [
        { id: 'a-3-1', name: 'Київ, пр-т Відрадний, 95', dir: 'dir-1' },
        { id: 'a-3-2', name: 'Вишневе, вул. Промислова, 4', dir: 'dir-2' }
      ]
    },
    {
      id: 'p-4', name: 'ФОП Коваленко І. П.', edrpou: '2894510733', priceType: 'pt-1',
      contracts: [{ id: 'c-4-1', name: 'Договір постачання № 318 від 02.07.2026', days: 3 }],
      addresses: [{ id: 'a-4-1', name: 'Одеса, вул. Балківська, 137', dir: 'dir-4' }]
    },
    {
      id: 'p-5', name: 'ТОВ «Гастроном Плюс»', edrpou: '37410285', priceType: 'pt-3',
      contracts: [{ id: 'c-5-1', name: 'Договір постачання № 91 від 19.03.2026', days: 10 }],
      addresses: [{ id: 'a-5-1', name: 'Київ, вул. Антоновича, 48', dir: 'dir-1' }]
    },
    {
      id: 'p-6', name: 'ТОВ «Хорека-Сервіс»', edrpou: '42013577', priceType: 'pt-1',
      contracts: [{ id: 'c-6-1', name: 'Договір постачання № 260 від 08.06.2026', days: 14 }],
      addresses: [{ id: 'a-6-1', name: 'Київ, вул. Дегтярівська, 21', dir: 'dir-1' }]
    }
  ];

  /* --- Номенклатура ----------------------------------------------------
     price — оптова ціна без ПДВ за одиницю; vat — ставка ПДВ;
     tare: true — зворотна тара (окрема таблична частина документа).      */
  const nomenclature = [
    { id: 'n-01', code: '00-0012', name: 'Тушка курчати-бройлера, 1 ґатунок', unit: 'кг', price: 92.40,  vat: 20 },
    { id: 'n-02', code: '00-0018', name: 'Філе куряче (грудка) охолоджене',   unit: 'кг', price: 184.50, vat: 20 },
    { id: 'n-03', code: '00-0021', name: 'Стегно куряче охолоджене',          unit: 'кг', price: 118.20, vat: 20 },
    { id: 'n-04', code: '00-0022', name: 'Гомілка куряча охолоджена',         unit: 'кг', price: 109.80, vat: 20 },
    { id: 'n-05', code: '00-0027', name: 'Крило куряче охолоджене',           unit: 'кг', price: 96.70,  vat: 20 },
    { id: 'n-06', code: '00-0034', name: 'Фарш курячий охолоджений',          unit: 'кг', price: 103.30, vat: 20 },
    { id: 'n-07', code: '00-0041', name: 'Печінка куряча охолоджена',         unit: 'кг', price: 74.90,  vat: 20 },
    { id: 'n-08', code: '00-0042', name: 'Серце куряче охолоджене',           unit: 'кг', price: 88.10,  vat: 20 },
    { id: 'n-09', code: '00-0043', name: 'Шлунок курячий охолоджений',        unit: 'кг', price: 69.40,  vat: 20 },
    { id: 'n-10', code: '00-0050', name: 'Набір для бульйону',                unit: 'кг', price: 48.60,  vat: 20 },
    { id: 'n-11', code: '00-0101', name: 'Ковбаса «Молочна» в/ґ',             unit: 'кг', price: 148.50, vat: 20 },
    { id: 'n-12', code: '00-0104', name: 'Сосиски «Дитячі»',                  unit: 'кг', price: 96.20,  vat: 20 },
    { id: 'n-13', code: '00-0112', name: 'Шинка «Делікатесна»',               unit: 'кг', price: 212.00, vat: 20 },
    { id: 'n-14', code: '00-0130', name: 'Котлета по-київськи, н/ф',          unit: 'кг', price: 162.70, vat: 20 },
    { id: 'n-15', code: '00-0133', name: 'Шашлик курячий у маринаді, н/ф',    unit: 'кг', price: 139.90, vat: 20 },
    { id: 'n-16', code: '00-0140', name: 'Котлета рубана куряча, н/ф',        unit: 'кг', price: 121.40, vat: 20 },
    { id: 'n-17', code: '00-0201', name: 'Яйце куряче С1',                    unit: 'дес', price: 52.80, vat: 14 },
    { id: 'n-18', code: '00-0210', name: 'Субпродукти заморожені, блок',      unit: 'кг', price: 41.20,  vat: 20 },
    { id: 't-01', code: '90-0001', name: 'Ящик полімерний Е2', unit: 'шт', price: 0, vat: 20, tare: true },
    { id: 't-02', code: '90-0002', name: 'Ящик полімерний Е3', unit: 'шт', price: 0, vat: 20, tare: true },
    { id: 't-03', code: '90-0010', name: 'Піддон дерев’яний 1200×800', unit: 'шт', price: 0, vat: 20, tare: true },
    { id: 't-04', code: '90-0015', name: 'Контейнер ізотермічний 60 л', unit: 'шт', price: 0, vat: 20, tare: true }
  ];

  /* --- Статуси (EnumRef.ПСТ_СтатусыЗаказаНаОтгрузку) ------------------- */
  const statuses = [
    { id: 'draft',   name: 'Чорновик',          cls: 'chip--draft' },
    { id: 'ready',   name: 'До відвантаження',  cls: 'chip--ready' },
    { id: 'shipped', name: 'Відвантажено',      cls: 'chip--shipped' }
  ];

  /* --- Ставки ПДВ (EnumRef.СтавкиНДС) ---------------------------------- */
  const vatRates = [20, 14, 7, 0];

  /* --- Журнал: готові замовлення --------------------------------------- */
  const orders = [
    {
      id: 'ord-142', number: 'ПСТ-00000142', date: '2026-11-27', org: 'org-1',
      internal: false, partner: 'p-1', contract: 'c-1-2', warehouse: 'wh-1',
      priceType: 'pt-2', currency: 'cur-1', shipDate: '2026-11-28', status: 'draft',
      delivery: true, address: 'a-1-1', department: 'dep-3', manager: 'man-1',
      user: 'usr-1', vatIncluded: false, comment: '',
      extId: '', extNumber: 'ORD-2026-11-9981', extDate: '27.11.2026',
      goods: [
        { nom: 'n-02', qty: 320,  price: 173.43 },
        { nom: 'n-03', qty: 480,  price: 111.11 },
        { nom: 'n-11', qty: 120,  price: 139.59 }
      ],
      tare: [ { nom: 't-01', qty: 48 }, { nom: 't-03', qty: 6 } ]
    },
    {
      id: 'ord-141', number: 'ПСТ-00000141', date: '2026-11-26', org: 'org-1',
      internal: false, partner: 'p-3', contract: 'c-3-1', warehouse: 'wh-1',
      priceType: 'pt-1', currency: 'cur-1', shipDate: '2026-11-27', status: 'ready',
      delivery: true, address: 'a-3-1', department: 'dep-1', manager: 'man-2',
      user: 'usr-1', vatIncluded: false, comment: 'Машина під завантаження о 05:30.',
      extId: '', extNumber: '', extDate: '',
      goods: [
        { nom: 'n-01', qty: 1200, price: 92.40 },
        { nom: 'n-06', qty: 260,  price: 103.30 },
        { nom: 'n-10', qty: 180,  price: 48.60 }
      ],
      tare: [ { nom: 't-02', qty: 72 } ]
    },
    {
      id: 'ord-140', number: 'ПСТ-00000140', date: '2026-11-26', org: 'org-1',
      internal: false, partner: 'p-2', contract: 'c-2-1', warehouse: 'wh-1',
      priceType: 'pt-2', currency: 'cur-1', shipDate: '2026-11-29', status: 'ready',
      delivery: true, address: 'a-2-1', department: 'dep-2', manager: 'man-3',
      user: 'usr-2', vatIncluded: true, comment: '',
      extId: '', extNumber: 'EDI-554120', extDate: '26.11.2026',
      goods: [
        { nom: 'n-12', qty: 340, price: 108.34 },
        { nom: 'n-13', qty: 90,  price: 239.04 },
        { nom: 'n-14', qty: 150, price: 183.52 }
      ],
      tare: [ { nom: 't-01', qty: 60 }, { nom: 't-03', qty: 8 } ]
    },
    {
      id: 'ord-139', number: 'ПСТ-00000139', date: '2026-11-25', org: 'org-1',
      internal: true, partner: 'wh-3', contract: '', warehouse: 'wh-1',
      priceType: 'pt-1', currency: 'cur-1', shipDate: '2026-11-25', status: 'shipped',
      delivery: false, address: '', department: 'dep-1', manager: 'man-1',
      user: 'usr-3', vatIncluded: false, comment: 'Внутрішнє переміщення в цех порізки.',
      extId: '', extNumber: '', extDate: '',
      goods: [ { nom: 'n-18', qty: 900, price: 41.20 } ],
      tare: []
    },
    {
      id: 'ord-138', number: 'ПСТ-00000138', date: '2026-11-24', org: 'org-1',
      internal: false, partner: 'p-6', contract: 'c-6-1', warehouse: 'wh-1',
      priceType: 'pt-1', currency: 'cur-1', shipDate: '2026-11-25', status: 'shipped',
      delivery: true, address: 'a-6-1', department: 'dep-1', manager: 'man-2',
      user: 'usr-2', vatIncluded: false, comment: '',
      extId: '', extNumber: '', extDate: '',
      goods: [
        { nom: 'n-02', qty: 210, price: 184.50 },
        { nom: 'n-15', qty: 140, price: 139.90 },
        { nom: 'n-05', qty: 300, price: 96.70 }
      ],
      tare: [ { nom: 't-04', qty: 12 } ]
    },
    {
      id: 'ord-137', number: 'ПСТ-00000137', date: '2026-11-24', org: 'org-1',
      internal: false, partner: 'p-5', contract: 'c-5-1', warehouse: 'wh-1',
      priceType: 'pt-3', currency: 'cur-1', shipDate: '2026-11-26', status: 'shipped',
      delivery: false, address: '', department: 'dep-3', manager: 'man-3',
      user: 'usr-1', vatIncluded: false, comment: 'Самовивіз.',
      extId: '', extNumber: '', extDate: '',
      goods: [
        { nom: 'n-17', qty: 400, price: 64.42 },
        { nom: 'n-07', qty: 120, price: 91.38 }
      ],
      tare: []
    },
    {
      id: 'ord-136', number: 'ПСТ-00000136', date: '2026-11-23', org: 'org-2',
      internal: false, partner: 'p-4', contract: 'c-4-1', warehouse: 'wh-2',
      priceType: 'pt-1', currency: 'cur-1', shipDate: '2026-11-24', status: 'shipped',
      delivery: true, address: 'a-4-1', department: 'dep-2', manager: 'man-1',
      user: 'usr-3', vatIncluded: false, comment: '',
      extId: '', extNumber: '', extDate: '',
      goods: [
        { nom: 'n-04', qty: 260, price: 109.80 },
        { nom: 'n-09', qty: 180, price: 69.40 },
        { nom: 'n-08', qty: 160, price: 88.10 }
      ],
      tare: [ { nom: 't-02', qty: 36 } ]
    }
  ];

  /* --- Залишки на складах ----------------------------------------------
     [кількість, у резерві під інші замовлення]. Доступно = кількість − резерв.
     У реальній базі це регістр накопичення «Товари на складах» і резерви
     за замовленнями; тут — статична таблиця для показу.                   */
  const stock = {
    'n-01': { 'wh-1': [1840, 620] },
    'n-02': { 'wh-1': [960, 320], 'wh-3': [120, 0] },
    'n-03': { 'wh-1': [1420, 480] },
    'n-04': { 'wh-1': [860, 260] },
    'n-05': { 'wh-1': [540, 300] },
    'n-06': { 'wh-1': [380, 260], 'wh-3': [150, 0] },
    'n-07': { 'wh-1': [220, 120] },
    'n-08': { 'wh-1': [310, 160] },
    'n-09': { 'wh-1': [190, 180] },
    'n-10': { 'wh-1': [640, 180] },
    'n-11': { 'wh-1': [420, 120] },
    'n-12': { 'wh-1': [680, 340] },
    'n-13': { 'wh-1': [150, 90] },
    'n-14': { 'wh-1': [240, 150] },
    'n-15': { 'wh-1': [310, 140] },
    'n-16': { 'wh-1': [520, 160] },
    'n-17': { 'wh-1': [900, 400] },
    'n-18': { 'wh-2': [2400, 900], 'wh-3': [310, 0] },
    't-01': { 'wh-1': [1250, 0], 'wh-2': [430, 0] },
    't-02': { 'wh-1': [880, 0] },
    't-03': { 'wh-1': [160, 0] },
    't-04': { 'wh-1': [45, 0] }
  };

  /** Залишок номенклатури на складі: {qty, reserved, free}. */
  function rest(nomId, warehouseId) {
    const row = (stock[nomId] || {})[warehouseId];
    const q = row ? row[0] : 0;
    const r = row ? row[1] : 0;
    return { qty: q, reserved: r, free: Math.max(q - r, 0) };
  }

  /* --- Пошук за id ------------------------------------------------------ */
  function byId(list, id) {
    for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  return {
    organizations, warehouses, priceTypes, currencies, departments,
    users, managers, directions, partners, nomenclature, statuses,
    vatRates, orders, stock, rest, byId,
    nextNumber: 143
  };
})();
