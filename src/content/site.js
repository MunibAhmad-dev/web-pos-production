// Words and links shared by the public pages and by the build step that turns them into plain
// HTML for search engines (scripts/prerender.mjs). Keep every claim true of the shipped app.
export const SITE = 'https://osatech.cloud';
export const WHATSAPP_NUMBER = '923298748232';
export const WHATSAPP_SHOWN = '+92 329 8748232';
export const CONTACT_EMAIL = 'munibahmad4735@gmail.com';
export const OWNER = { name: 'Munib Ahmad', url: 'https://munibahmadvfx.vercel.app/', shown: 'munibahmadvfx.vercel.app' };
export const waLink = (msg) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;

export const HOME = {
  path: '/',
  title: 'OsaTech POS: shop billing, khata and stock software in Pakistan',
  description: 'Point of sale software for shops in Pakistan. Make a bill and the khata, stock and cash update with it. Works without internet, prints thermal receipts, and shows your sales on your phone.',
  faq: [
    {
      q: 'What is OsaTech POS?',
      a: 'It is point of sale and bookkeeping software for shops in Pakistan. You bill customers on a counter PC, and it keeps customer and vendor khata, stock, cash, expenses and profit from those bills. The owner can check all of it on the web from a phone or laptop.',
    },
    {
      q: 'Does it work without internet?',
      a: 'Yes. The counter app runs on your own Windows PC and saves every sale there first. When the internet comes back, it uploads what it missed.',
    },
    {
      q: 'Which shops is it made for?',
      a: 'General stores, grocery and kiryana shops, wholesalers, pharmacies, bakeries, dry fruit shops, hardware shops and stationery shops. You switch on the parts your trade needs.',
    },
    {
      q: 'Which printers and scanners can I use?',
      a: '80 mm thermal receipt printers, normal A4 printers, and barcode scanners.',
    },
    {
      q: 'Can I see my shop from home?',
      a: 'Yes. Sign in at osatech.cloud on any phone or laptop to see today’s sales, profit, khata and stock as the counter PC uploads them.',
    },
    {
      q: 'How do I start, and what does it cost?',
      a: `Register your store on this site, or message us on WhatsApp at ${WHATSAPP_SHOWN} for the current price. We help you enter your products, opening stock and khata balances.`,
    },
  ],
};

export const TOUR = {
  path: '/shop-tour',
  bg: '#12805a',
  title: 'Shop tour: every part of OsaTech POS on one 3D map',
  description: 'Roll through OsaTech POS in 3D: dashboard, sales, customers, vendors, inventory, expenses, loans, accounts and settings, and what each one does for your shop.',
};

/* One page per thing shop owners search for. `still` is a picture of that stop in the 3D scene. */
export const TOPICS = [
  {
    slug: 'khata-software', name: 'Khata', still: 'khata', bg: '#a81c2b', ink: '#ffffff',
    title: 'Khata software for shops: customer udhar and vendor balances | OsaTech',
    description: 'Keep customer udhar and vendor khata without a register. Credit bills, payments and returns post by themselves, and you can send a statement on WhatsApp.',
    h1: 'Khata software that keeps itself up to date',
    lead: 'Sell on credit at the counter and the customer’s balance is already right. No writing it down twice, and no arguing over the total.',
    parts: [
      ['Every credit bill lands in the khata', 'Choose Khata instead of Cash when you bill, and the amount is added to that customer’s account with the bill number, date and items behind it.'],
      ['Payments come off the right balance', 'Record full or part payments, and advances. Returns lower the balance too. The running balance shows after every entry.'],
      ['Send the statement on WhatsApp', 'Pick a week, a month or your own dates and send a PDF or a picture. The customer sees the same entries you do.'],
      ['Vendors have a khata as well', 'Purchases, vendor returns and payments keep what you owe each vendor, with a statement you can send them.'],
      ['Know who owes you today', 'See customers with dues in one list and send payment reminders, instead of turning pages at the end of the month.'],
    ],
    faq: [
      { q: 'Can I bring my old khata balances?', a: 'Yes. Enter each customer’s and vendor’s opening balance when you start, and new bills add on from there. We help you with this at setup.' },
      { q: 'Can a customer pay part of the bill and leave the rest on khata?', a: 'Yes. Enter what they paid now, and the remainder goes to their khata.' },
    ],
  },
  {
    slug: 'pharmacy-pos', name: 'Pharmacy', still: 'till', bg: '#0f6b4a', ink: '#ffffff',
    title: 'Pharmacy POS software with batch and expiry | OsaTech',
    description: 'Medical store software for Pakistan: sell by batch, see what expires soon, keep each batch’s own price, and bill with or without internet.',
    h1: 'Pharmacy software that watches your expiry dates',
    lead: 'Every batch keeps its own expiry, stock and price, so the older one leaves the shelf first.',
    parts: [
      ['Sell from the batch that expires first', 'When a medicine has more than one batch, the earliest expiry is offered first. You can pick another batch at the counter.'],
      ['See what is about to expire', 'The dashboard lists medicines close to expiry while there is still time to sell or return them.'],
      ['Each batch has its own price', 'New stock at a new rate doesn’t change the price of the stock already on your shelf.'],
      ['Purchases fill the batches', 'Enter the vendor’s bill with batch number and expiry, and the stock is ready to sell.'],
      ['Khata, returns and daily cash included', 'Credit customers, vendor balances, returns and the day’s cash work the same way as in any OsaTech shop.'],
    ],
    faq: [
      { q: 'Will it stop me selling an old batch by mistake?', a: 'It offers the batch with the earliest expiry first and shows the expiry at the counter, so the person billing can see it before selling.' },
      { q: 'Does it work when the internet is down?', a: 'Yes. Billing runs on the counter PC and uploads later.' },
    ],
  },
  {
    slug: 'wholesale-pos', name: 'Wholesale', still: 'stock', bg: '#f0b04f', ink: '#0e1b2c',
    title: 'Wholesale POS software: cartons, loose boxes and price lists | OsaTech',
    description: 'Wholesale billing software for Pakistan. Sell by carton or loose box at the right price for each, set special customer prices, and keep dues in the khata.',
    h1: 'Wholesale billing in cartons and loose boxes',
    lead: 'Put three cartons and two loose boxes on the same bill, each at its own price, and the stock still adds up.',
    parts: [
      ['Carton price and loose price', 'Set how many boxes are in a carton and the price of each. Bill either one, and the count stays right.'],
      ['Special prices for regular customers', 'Give a customer their own price for a product and it fills in when you bill them.'],
      ['A warning before you sell at a loss', 'If a price goes below what you paid, the app tells you before the bill is made.'],
      ['Price list ready to share', 'Print or send your wholesale price list without typing it again.'],
      ['Big credit, kept straight', 'Long-running customer and vendor khata with part payments, advances and statements for any dates.'],
    ],
    faq: [
      { q: 'Can I sell retail and wholesale from the same shop?', a: 'Yes. The same product can have a retail price and wholesale prices.' },
      { q: 'What if a box is sold loose from a sealed carton?', a: 'The stock is counted in boxes underneath, so opening a carton is handled for you.' },
    ],
  },
  {
    slug: 'stock-management', name: 'Stock', still: 'stock', bg: '#f0b04f', ink: '#0e1b2c',
    title: 'Stock management software for shops in Pakistan | OsaTech',
    description: 'Shop inventory software: stock goes down with every bill and up with every purchase, with low stock alerts, barcode labels and adjustments you can trace.',
    h1: 'Stock that counts itself down as you sell',
    lead: 'Each bill takes the items off your stock and each purchase puts them back on, so you know what you have without walking to the shelf.',
    parts: [
      ['Low stock before it runs out', 'Choose the level that counts as low in your shop, and products that reach it show up in the low stock list.'],
      ['Purchases update cost and stock', 'Record what you bought, from whom and at what rate. Returns to the vendor are counted too.'],
      ['Adjustments leave a trail', 'Damaged, missing or recounted? Correct the stock and the change is written down, so you can see why a number moved.'],
      ['Barcodes', 'Scan to bill, and print barcode labels for products that don’t have one.'],
      ['What your stock is worth', 'See the value of everything on your shelves at cost, next to your sales and profit.'],
    ],
    faq: [
      { q: 'Do I have to count everything before starting?', a: 'You enter opening stock for your products once. Many shops start with their fast-moving items and add the rest over the first weeks.' },
      { q: 'Can I check stock from my phone?', a: 'Yes. Stock shows on the web dashboard as the counter PC uploads it.' },
    ],
  },
  {
    slug: 'offline-pos', name: 'Works offline', still: 'offline', bg: '#0a1526', ink: '#ffffff',
    title: 'Offline POS software: keep billing without internet | OsaTech',
    description: 'A POS that keeps working when the internet doesn’t. Sales are saved on your own PC first and upload by themselves when the connection is back.',
    h1: 'A POS that keeps billing when the internet stops',
    lead: 'Customers don’t wait for the internet. The counter app runs on your own PC, so neither does billing.',
    parts: [
      ['Saved on your PC first', 'Every bill, payment and purchase is written to the counter PC the moment you make it.'],
      ['Uploads by itself later', 'When the connection returns, the app sends what is waiting. You don’t have to press anything.'],
      ['The owner still sees it from home', 'Once uploaded, sales, khata, stock and profit show on the web dashboard on any phone or laptop.'],
      ['Receipts print as normal', 'Thermal and A4 printing don’t need the internet.'],
      ['Backups', 'Keep a backup of your shop’s data as well as the cloud copy.'],
    ],
    faq: [
      { q: 'How long can it run without internet?', a: 'Billing does not depend on the connection. The web dashboard simply shows older numbers until the PC is online again.' },
      { q: 'Does the web dashboard work offline?', a: 'No. The web dashboard needs the internet. The counter app on your PC does not.' },
    ],
  },
  {
    slug: 'general-store-pos', name: 'General store', still: 'till', bg: '#0b63b5', ink: '#ffffff',
    title: 'General store and kiryana POS software in Pakistan | OsaTech',
    description: 'Billing software for general stores, grocery and kiryana shops: barcode or name search, thermal receipts, customer khata, stock and daily closing.',
    h1: 'Billing for general stores and kiryana shops',
    lead: 'A fast counter in the evening rush, and a clear answer at closing time: what you sold, what’s in the drawer and who still owes you.',
    parts: [
      ['Scan or type', 'Scan the barcode or type a few letters of the name. Change the quantity, give a discount, print.'],
      ['Cash, card or khata', 'Take any of them, or split a bill between cash now and khata for the rest.'],
      ['Close the day in one page', 'Sales, expenses and payments add up to what should be in the drawer. Count it and close.'],
      ['Staff sign in with their own name', 'See who made a bill, changed a price or recorded a payment.'],
      ['Returns without confusion', 'Take an item back from its bill. The stock goes up, and the money or khata is corrected.'],
    ],
    faq: [
      { q: 'Is it hard to learn?', a: 'If you can use WhatsApp on a computer, you can bill on it. We help you set up your products and make your first bills.' },
      { q: 'What computer do I need?', a: 'A Windows PC or laptop for the counter. The web dashboard opens in any modern browser.' },
    ],
  },
];

export const topicBySlug = (slug) => TOPICS.find(t => t.slug === slug);
