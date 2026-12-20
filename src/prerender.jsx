// Build-time only: turns the public pages into plain HTML so search engines and link previews
// read the real words without running any script. Used by scripts/prerender.js.
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import HomeContent from './components/home/HomeContent';
import TopicPage from './pages/TopicPage';
import TourContent from './components/tour/TourContent';
import { CONTACT_EMAIL, HOME, OWNER, SITE, TOPICS, TOUR, WHATSAPP_NUMBER } from './content/site';

const html = (path, page) => renderToStaticMarkup(<StaticRouter location={path}>{page}</StaticRouter>);

const org = {
  '@type': 'Organization', '@id': `${SITE}/#org`, name: 'OsaTech', url: `${SITE}/`, logo: `${SITE}/icon-512.png`,
  contactPoint: { '@type': 'ContactPoint', contactType: 'sales', telephone: `+${WHATSAPP_NUMBER}`, email: CONTACT_EMAIL, areaServed: 'PK' },
  founder: { '@type': 'Person', name: OWNER.name, url: OWNER.url, jobTitle: 'Full-stack engineer' },
};
const software = {
  '@type': 'SoftwareApplication', '@id': `${SITE}/#pos`, name: 'OsaTech POS', url: `${SITE}/`,
  applicationCategory: 'BusinessApplication', applicationSubCategory: 'Point of sale software',
  operatingSystem: 'Windows, Web', description: HOME.description, image: `${SITE}/og/home.jpg`,
  featureList: ['Billing with barcode or name search', 'Customer and vendor khata', 'Works without internet', 'Stock with low stock alerts', 'Carton and loose box pricing', 'Pharmacy batches and expiry', 'Thermal and A4 receipts', 'Purchases and returns', 'Expenses, cash and daily close', 'Profit and sales reports', 'Web dashboard for the owner'],
  publisher: { '@id': `${SITE}/#org` },
};
const questions = (faq) => ({
  '@type': 'FAQPage',
  mainEntity: faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
});
const graph = (...items) => ({ '@context': 'https://schema.org', '@graph': items });

/** [{ path, title, description, bg, image, body, data }] */
export const pages = () => [
  {
    ...HOME, bg: '#0b63b5', image: '/og/home.jpg', body: html('/', <HomeContent />),
    data: graph(org, { '@type': 'WebSite', '@id': `${SITE}/#site`, name: 'OsaTech', url: `${SITE}/`, publisher: { '@id': `${SITE}/#org` } }, software, questions(HOME.faq)),
  },
  ...TOPICS.map(topic => ({
    path: `/${topic.slug}`, title: topic.title, description: topic.description, bg: topic.bg, image: `/og/${topic.slug}.jpg`,
    body: html(`/${topic.slug}`, <TopicPage topic={topic} />),
    data: graph(org, software, {
      '@type': 'WebPage', name: topic.h1, url: `${SITE}/${topic.slug}`, description: topic.description, about: { '@id': `${SITE}/#pos` },
    }, {
      '@type': 'BreadcrumbList',
      itemListElement: [{ '@type': 'ListItem', position: 1, name: 'OsaTech', item: `${SITE}/` }, { '@type': 'ListItem', position: 2, name: topic.name, item: `${SITE}/${topic.slug}` }],
    }, questions(topic.faq)),
  })),
  {
    ...TOUR, image: '/og/shop-tour.jpg', body: html(TOUR.path, <TourContent />),
    data: graph(org, software, { '@type': 'WebPage', name: TOUR.title, url: SITE + TOUR.path, description: TOUR.description, about: { '@id': `${SITE}/#pos` } }),
  },
  // People search for these two by name; their forms are drawn by the app.
  { path: '/login', title: 'Sign in to your shop | OsaTech POS', description: 'Sign in to OsaTech POS with your shop’s mobile number to see today’s sales, khata, stock and profit.', bg: '#cfe3f5', image: '/og/home.jpg', body: '' },
  { path: '/register', title: 'Register your store | OsaTech POS', description: 'Open an OsaTech POS account for your shop. It takes about a minute, and we help you set up products, stock and khata balances.', bg: '#0b63b5', image: '/og/home.jpg', body: '' },
];
