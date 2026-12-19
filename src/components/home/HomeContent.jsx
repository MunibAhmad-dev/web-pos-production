import { useRef } from 'react';
import { Link } from 'react-router-dom';
import CounterStage from './CounterStage';
import { Contact, Questions, SiteFooter, SiteNav, usePageMeta } from './SiteParts';
import ChatButton from '../chat/ChatButton';
import useAddress from './useAddress';
import { HOME, waLink } from '../../content/site';
import './home.css';
import '../tour/tour.css';

const WHITE = '#ffffff';
const INK = '#0e1b2c';

/* One bill's journey. The 3D scene in components/home/scene.js has one camera stop for each
   of these, in the same order: add or remove one there too. */
const CHAPTERS = [
  {
    id: 'top', bg: '#0b63b5', ink: WHITE, hold: 0.35,
    body: (
      <>
        <h1>The shop counter that writes its own khata</h1>
        <p>
          OsaTech is point of sale and bookkeeping for shops in Pakistan. Make one bill, and the
          khata, stock and cash are done with it. Scroll to follow one.
        </p>
        <div className="hp-cta">
          <Link to="/register" className="hp-btn fill">Register your store</Link>
          <Link to="/login" className="hp-btn line">Sign in</Link>
        </div>
      </>
    ),
  },
  {
    id: 'how', still: 'bill', bg: '#1170c4', ink: WHITE, hold: 0.9, right: true,
    body: (
      <>
        <h2>Billed in seconds</h2>
        <p>
          Scan a barcode or search by name. Take cash, card or credit, and print a thermal or A4
          receipt while the customer is still packing up.
        </p>
      </>
    ),
  },
  {
    id: 'offline', still: 'offline', bg: '#0a1526', ink: WHITE, hold: 0.6,
    body: (
      <>
        <h2>Internet gone? Keep selling</h2>
        <p>
          The counter app runs on your own PC. Every sale is saved there first, then uploads by
          itself when the connection comes back. <Link to="/offline-pos">Working offline</Link>
        </p>
      </>
    ),
  },
  {
    id: 'khata', still: 'khata', bg: '#a81c2b', ink: WHITE, hold: 0.9,
    body: (
      <>
        <h2>The khata is already written</h2>
        <p>
          Credit sales, payments and returns go straight into each customer’s and vendor’s
          account. Send the statement on WhatsApp for any week, month or dates you pick. <Link to="/khata-software">More on khata</Link>
        </p>
      </>
    ),
  },
  {
    id: 'stock', still: 'stock', bg: '#f0b04f', ink: INK, hold: 0.9,
    body: (
      <>
        <h2>The stock has counted itself down</h2>
        <p>
          Sell by carton or by loose piece, each at its own price, and the count stays right.
          You hear about low stock before the shelf is empty. <Link to="/stock-management">More on stock</Link>
        </p>
      </>
    ),
  },
  {
    id: 'anywhere', still: 'phone', bg: '#d3e6f7', ink: INK, hold: 0.7,
    body: (
      <>
        <h2>And you saw it from home</h2>
        <p>
          Today’s sales, profit, khata and stock on any phone or laptop, without calling the
          shop to ask.
        </p>
        <div className="hp-cta">
          <Link to="/register" className="hp-btn fill">Register your store</Link>
        </div>
      </>
    ),
  },
];

const MORE = [
  ['Pharmacy batches and expiry', 'Pick the batch as you sell, see what expires soon, and keep each batch’s own price.'],
  ['Purchases and vendors', 'Record vendor bills, returns and stock adjustments, and see what you owe each vendor.'],
  ['Cash, bank and daily close', 'Every sale, expense and payment lands in the right account. Close the day with a one-page report.'],
  ['Staff and payroll', 'Salaries, advances and attendance, worked out at the end of the month.'],
  ['Partners', 'Each partner’s share of the profit, and what they have already drawn.'],
  ['The printer you already own', 'Works with 80 mm thermal printers, A4 printers and barcode scanners.'],
];

const PLACES = [
  ...CHAPTERS,
  ...['features', 'apps', 'questions', 'contact', 'tour'].map(id => ({ id, bg: CHAPTERS[0].bg })),
];

export default function HomeContent() {
  usePageMeta(HOME);
  useAddress(PLACES);
  const root = useRef(null);
  return (
    <div className="hp" ref={root} data-past="no">
      <SiteNav home />
      <main>
        <CounterStage chapters={CHAPTERS} rootRef={root} />

        <section className="hp-band">
          <p className="hp-trades">
            Set up for <Link to="/general-store-pos">general stores</Link>, <Link to="/wholesale-pos">wholesale</Link>,{' '}
            <Link to="/pharmacy-pos">pharmacies</Link>, bakeries, dry fruits, hardware, grocery and stationery.
          </p>
        </section>

        <section id="features" className="hp-band hp-more">
          <h2>The rest of the shop is covered too</h2>
          <dl>
            {MORE.map(([title, body]) => <div key={title}><dt>{title}</dt><dd>{body}</dd></div>)}
          </dl>
        </section>

        <section id="apps" className="hp-band hp-apps">
          <h2>Three apps, one for your trade</h2>
          <ul>
            <li>
              <h3>Retail POS</h3>
              <p>Billing, khata, stock, purchases, accounts and reports for shops, wholesalers and pharmacies. Desktop and web.</p>
              <Link to="/login">Sign in</Link>
            </li>
            <li>
              <h3>Factory ERP <em>We’re working on it</em></h3>
              <p>For makers who assemble to order: parts used up on every sale, parts stock and vendor payables.</p>
              <a href={waLink('Hi, please tell me when OsaTech Factory ERP is ready.')} target="_blank" rel="noopener noreferrer">Tell me when it’s ready</a>
            </li>
            <li>
              <h3>Tailor App</h3>
              <p>Saved measurements for every customer, orders from received to delivered, advances and balance due. Desktop.</p>
              <a href={waLink('Hi, I’d like to know more about the OsaTech Tailor App.')} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a>
            </li>
          </ul>
        </section>

        <Questions title="Questions shop owners ask" items={HOME.faq} />
        <Contact />

        <section id="tour" className="hp-band hp-map">
          <div>
            <h2>See the whole shop on one map</h2>
            <p>The dashboard, the till, the khata, the cash box: nine stops along a receipt that turned into a road.</p>
            <Link to="/shop-tour" className="hp-btn">Take the 3D tour</Link>
          </div>
          <Link to="/shop-tour" tabIndex={-1} aria-hidden="true"><img src="/home/still-tour.webp" alt="" width="1600" height="1100" loading="lazy" /></Link>
        </section>
      </main>
      <SiteFooter />
      <ChatButton />
    </div>
  );
}
