// The stops on the shop tour, in the order of the road. The 3D map (map.js) has one station for
// each, in the same order. Names match the app's own menu.
export const STOPS = [
  { id: 'dashboard', name: 'Dashboard', still: 'phone', text: 'Open the app and see how the shop is doing: sales, profit, cash collected and what is running low. Look at today, the week, the month or the year.' },
  { id: 'sales', name: 'Sales', still: 'till', text: 'Scan a barcode or type the name, set the quantity, give a discount. Take cash, card or khata, and print the bill.' },
  { id: 'customers', name: 'Customers', still: 'khata', text: 'Every customer has a khata that fills itself from their bills, payments and returns. Send the statement on WhatsApp, and see who still owes you.', link: ['/khata-software', 'More on khata'] },
  { id: 'vendors', name: 'Vendors', text: 'Enter a vendor’s bill and the goods go into stock. Payments and returns come off what you owe them.' },
  { id: 'stock', name: 'Inventory', still: 'stock', text: 'Each sale takes goods out and each purchase puts them in. Correct a count when you need to, and the change is written down.', link: ['/stock-management', 'More on stock'] },
  { id: 'expenses', name: 'Expenses', text: 'Electricity, rent, tea, repairs. Write each one down once, and your net profit already has it taken off.' },
  { id: 'loans', name: 'Loans', text: 'Money you lent and money you borrowed, kept apart from the khata. Record each payment until both sides are even, and send a PDF statement.' },
  { id: 'accounts', name: 'Accounts & Cash', road: 'Accounts', text: 'See how much is in the drawer and how much is in the bank. At night, count the cash and close the day.' },
  { id: 'settings', name: 'Settings', text: 'Put your logo on the receipt, add your staff, set a PIN, and switch on only the parts your kind of shop needs.' },
];
