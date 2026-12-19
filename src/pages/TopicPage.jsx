import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Contact, Questions, SiteFooter, SiteNav, usePageMeta } from '../components/home/SiteParts';
import ChatButton from '../components/chat/ChatButton';
import { turnTabIcon } from '../components/brand/tabIcon';
import { TOPICS } from '../content/site';
import '../components/home/home.css';

/** One subject shop owners search for, such as khata or pharmacy billing. */
export default function TopicPage({ topic }) {
  usePageMeta(topic);
  useEffect(() => { window.scrollTo(0, 0); turnTabIcon(topic.bg); }, [topic]);
  const others = TOPICS.filter(t => t !== topic);
  return (
    <div className="hp hp-topic" style={{ '--stage-bg': topic.bg, '--stage-ink': topic.ink }}>
      <SiteNav />
      <main>
        <section className="hp-lede">
          <div className="hp-copy">
            <h1>{topic.h1}</h1>
            <p>{topic.lead}</p>
            <div className="hp-cta">
              <Link to="/register" className="hp-btn fill">Register your store</Link>
              <Link to="/#how" reloadDocument className="hp-btn line">See it work</Link>
            </div>
          </div>
          <img src={`/home/still-${topic.still}.webp`} alt="" width="1400" height="1120" fetchPriority="high" />
        </section>

        <section className="hp-band hp-parts">
          {topic.parts.map(([title, body]) => <div key={title}><h2>{title}</h2><p>{body}</p></div>)}
        </section>

        <Questions title="Questions shop owners ask" items={topic.faq} />

        <section className="hp-band hp-others">
          <h2>More of what it does</h2>
          <ul>{others.map(t => <li key={t.slug}><Link to={`/${t.slug}`}>{t.name}</Link></li>)}</ul>
        </section>

        <Contact />
      </main>
      <SiteFooter />
      <ChatButton />
    </div>
  );
}
