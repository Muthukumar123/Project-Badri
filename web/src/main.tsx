
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type Lang = 'en' | 'ta';
type Session = { username: string; role: 'Owner' | 'Accounts' | 'Salesman' };
type Retailer = { id: string; name: string; beat: string };
type Balance = { id: string; name: string; beat: string; due: number; pending: number; unallocated: number };
type Bill = { id: string; retailerId: string; billNo: string; amount: number; dueDate: string };
type Collection = { id: string; retailerId: string; amount: number; mode: string; state: string; businessDate: string };
type CashHandover = { id: string; salesmanId: string; date: string; counted: number; expected: number; difference: number; reason: string | null; status: string };
type DocumentRecord = { id: string; type: string; filename: string; state: string; createdAtUtc: string };
type OcrResult = { status: string; text?: string; fields?: Record<string, { content?: string; valueString?: string; valueNumber?: number; valueCurrency?: { amount?: number }; confidence?: number }>; error?: string };
type Tab = 'home' | 'collect' | 'shops' | 'cash' | 'documents' | 'help';

const translate = {
  en: {
    brand: 'Badri TradeFlow', business: 'Simple business. Better control.', enter: 'Open TradeFlow Portal',
    login: 'Sign in', user: 'User ID', password: 'Password', logout: 'Sign out',
    home: 'Today', collect: 'Collect money', shops: 'Shops & dues', cash: 'Cash handover',
    documents: 'Scan a bill', help: 'Ask for help', start: 'Start here', welcome: 'What would you like to do?',
    shop: 'Select the shop', bill: 'Select a bill', oldBill: 'Old bill number', amount: 'Amount received',
    method: 'How did they pay?', save: 'Save receipt', pending: 'Awaiting confirmation',
    received: 'Recent receipts', totalDue: 'Money to collect', retailerCount: 'Total shops',
    addShop: 'Add a shop', shopName: 'Shop name', beat: 'Area / route', opening: 'Old balance (unverified)',
    newBill: 'Add bill', billNo: 'Bill number', dueDate: 'Due date', add: 'Save',
    counted: 'Money counted', businessDate: 'Collection date', difference: 'Difference reason (if any)',
    submit: 'Send cash to owner', approve: 'Approve handover', reviewNote: 'Review note',
    upload: 'Upload real PDF or photo', choose: 'Choose a file', review: 'Review extracted text',
    accept: 'Verified', reject: 'Reject', openOriginal: 'View original file',
    chatbot: 'Ask the TradeFlow assistant', ask: 'Ask question', aiPlaceholder: 'How do I collect money from a shop?',
    send: 'Send', field: 'Extracted invoice fields', noData: 'Nothing recorded yet.',
    billTypes: 'Document type', supplier: 'Supplier invoice', delivery: 'Delivery sheet', collectionSheet: 'Collection sheet',
    how: 'Simple steps for every day', docsNote: 'Check the original PDF before verifying. Approval never changes stock or money automatically.',
    back: 'Go to website', next: 'Continue', security: 'Your login is protected. Do not share your password.',
    loginHint: 'Sign in with the user ID provided by your business owner.',
    billHint: 'If this is an older bill, enter its printed number below.',
    cashHint: 'Count the notes you physically have. UPI is not cash.',
    lang: 'தமிழ்', download: 'Receipt PDF', allReceipts: 'Receipts',
    role: 'Signed in as', verifyStatus: 'Status', details: 'See details', processing: 'Working…',
    emptyDocs: 'No bills or sheets uploaded yet.'
  },
  ta: {
    brand: 'பத்ரி TradeFlow', business: 'எளிய வியாபாரம். சரியான கணக்கு.', enter: 'TradeFlow செயலியைத் திறக்க',
    login: 'உள்நுழைக', user: 'பயனர் பெயர்', password: 'கடவுச்சொல்', logout: 'வெளியேறு',
    home: 'இன்று', collect: 'பணம் வசூல்', shops: 'கடைகள் & பாக்கி', cash: 'பண ஒப்படைப்பு',
    documents: 'பில் / PDF', help: 'உதவி கேளுங்கள்', start: 'இங்கே தொடங்குங்கள்', welcome: 'இன்று என்ன வேலை?',
    shop: 'கடையைத் தேர்வு செய்க', bill: 'பில்லைத் தேர்வு செய்க', oldBill: 'பழைய பில் எண்', amount: 'வாங்கிய தொகை',
    method: 'எப்படி பணம் பெற்றீர்கள்?', save: 'ரசீதை சேமி', pending: 'உறுதிப்படுத்த வேண்டும்',
    received: 'கடைசி ரசீதுகள்', totalDue: 'வரவேண்டிய பணம்', retailerCount: 'கடைகள்',
    addShop: 'கடை சேர்க்க', shopName: 'கடை பெயர்', beat: 'பகுதி / வழி', opening: 'பழைய பாக்கி (சரிபார்க்கவில்லை)',
    newBill: 'பில் சேர்க்க', billNo: 'பில் எண்', dueDate: 'கடைசி நாள்', add: 'சேமி',
    counted: 'எண்ணிய பணம்', businessDate: 'வசூல் தேதி', difference: 'பண வேறுபாட்டிற்கு காரணம்',
    submit: 'உரிமையாளரிடம் ஒப்படை', approve: 'ஒப்படைப்பை ஏற்க', reviewNote: 'சரிபார்ப்பு குறிப்பு',
    upload: 'உண்மையான PDF / படம் சேர்க்க', choose: 'கோப்பைத் தேர்வு செய்க', review: 'படித்த விவரங்களைச் சரிபார்',
    accept: 'சரிபார்க்கப்பட்டது', reject: 'நிராகரி', openOriginal: 'அசல் கோப்பைப் பார்',
    chatbot: 'TradeFlow உதவியாளரிடம் கேளுங்கள்', ask: 'கேள்வி கேளுங்கள்', aiPlaceholder: 'கடையில் பணம் வசூலிப்பது எப்படி?',
    send: 'அனுப்பு', field: 'பில்லில் படித்த விவரங்கள்', noData: 'இன்னும் பதிவுகள் இல்லை.',
    billTypes: 'ஆவண வகை', supplier: 'சப்ளையர் பில்', delivery: 'டெலிவரி சீட்டு', collectionSheet: 'வசூல் சீட்டு',
    how: 'தினமும் சில எளிய படிகள்', docsNote: 'ஏற்பதற்கு முன் அசல் PDF-ஐ சரிபார்க்கவும். பொருள் இருப்பு அல்லது பணக் கணக்கு தானாக மாறாது.',
    back: 'இணையதளத்துக்கு', next: 'தொடரவும்', security: 'கடவுச்சொல்லை மற்றவரிடம் பகிர வேண்டாம்.',
    loginHint: 'உரிமையாளர் கொடுத்த பயனர் பெயரில் உள்நுழையவும்.',
    billHint: 'பழைய பில் என்றால் கீழே அதன் எண்ணை உள்ளிடவும்.',
    cashHint: 'கையில் உள்ள நோட்டுகளை மட்டும் எண்ணவும். UPI பணம் இதில் சேராது.',
    lang: 'English', download: 'PDF ரசீது', allReceipts: 'ரசீதுகள்',
    role: 'பயனர்', verifyStatus: 'நிலை', details: 'விவரம்', processing: 'செயல்படுகிறது…',
    emptyDocs: 'இன்னும் பில் / சீட்டு பதிவேற்றப்படவில்லை.'
  }
};
const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0));
const indiaDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

async function send<T>(path: string, method = 'GET', payload?: unknown): Promise<T> {
  const isForm = payload instanceof FormData;
  const headers: Record<string, string> = { 'X-Requested-With': 'BadriPortal' };
  if (payload && !isForm) headers['Content-Type'] = 'application/json';
  if (path === '/api/v1/collections' && method === 'POST') headers['Idempotency-Key'] = crypto.randomUUID();
  const response = await fetch(path, {
    method, headers, credentials: 'same-origin',
    body: payload ? (isForm ? payload : JSON.stringify(payload)) : undefined
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? 'Unable to complete. Please try again.');
  return result as T;
}

function Brand({ dark = false }: { dark?: boolean }) {
  return <div className={'brand '+(dark ? 'brand-dark' : '')}><span className="brand-symbol">B</span><div><strong>BADRI<span>TradeFlow</span></strong><small>DHARMAPURI · தமிழ் நாடு</small></div></div>;
}
function PublicSite() {
  const [lang, setLang] = useState<Lang>('ta');
  const t = translate[lang];
  return <div className="public-site">
    <div className="public-top"><div className="wrap public-nav"><Brand/><nav className="site-links"><a href="#how">How it works</a><a href="#features">Features</a><a href="#why">Why Badri</a></nav><div className="top-buttons"><button className="language" onClick={()=>setLang(lang==='ta'?'en':'ta')}>{t.lang}</button><a className="button dark-button" href="/app">{t.login} →</a></div></div></div>
    <main>
      <section className="hero"><div className="wrap hero-grid"><div className="hero-copy">
        <p className="eyebrow"><span className="eyebrow-dot"/> BUILT FOR EVERYDAY TRADERS</p>
        <h1>{lang==='ta' ? <>கடை கணக்கு.<br/><em>இனி சுலபம்.</em></> : <>Every shop.<br/><em>Every rupee.</em><br/>In one place.</>}</h1>
        <p className="hero-description">{lang==='ta'?'வசூல், பில், கடை பாக்கி, பண ஒப்படைப்பு — அனைத்தையும் ஒரே இடத்தில் எளிமையாக நிர்வகிக்கலாம்.':'Manage collections, invoices, retailer dues and daily cash handover without complicated software.'}</p>
        <div className="hero-cta"><a className="button primary-button" href="/app">{t.enter} <span>↗</span></a><a className="text-link" href="#how">{t.how} ↓</a></div>
        <div className="hero-proof"><span>✓ தமிழ் + English</span><span>✓ PDF / Photo upload</span><span>✓ Human-verified OCR</span></div>
      </div>
      <div className="hero-visual" aria-label="Illustration of the collection-to-review workflow">
        <div className="visual-top"><span className="live-dot"/> DAILY WORKFLOW <span>01 — 04</span></div>
        <div className="workflow-illustration">
          <div className="workflow-line"><span className="workflow-icon">₹</span><div><b>01 · Record collection</b><small>Cash · UPI · Bank · Cheque</small></div><i>→</i></div>
          <div className="workflow-line"><span className="workflow-icon">▤</span><div><b>02 · Upload a bill</b><small>PDF or clear phone photo</small></div><i>→</i></div>
          <div className="workflow-line"><span className="workflow-icon">◎</span><div><b>03 · Check extracted details</b><small>Review against the original</small></div><i>→</i></div>
          <div className="workflow-line"><span className="workflow-icon">✓</span><div><b>04 · Owner checks & closes</b><small>No silent posting or bank clearance</small></div><i>✓</i></div>
        </div><div className="visual-bottom"><span>Designed for real shop-floor tasks.</span><span>BADRI / TRADEFLOW</span></div>
      </div></div></section>
      <section id="features" className="wrap feature-section"><div className="section-head"><p className="eyebrow">WHAT YOU CAN DO</p><h2>{lang==='ta'?'தினமும் செய்யும் வேலைகள். ஒரே இடத்தில்.':'Less paperwork. More clarity.'}</h2><p>No invented balances or dummy approvals. Your saved records stay tied to your business account.</p></div>
      <div className="feature-cards">
        <article><span className="feature-num">01 / COLLECTIONS</span><div className="feature-glyph">₹</div><h3>{t.collect}</h3><p>Record cash, UPI or bank collection and get a real downloadable receipt PDF.</p></article>
        <article><span className="feature-num">02 / DOCUMENTS</span><div className="feature-glyph">▤</div><h3>{t.documents}</h3><p>Upload an original supplier bill or delivery sheet. OCR is enabled when the business connects Azure AI.</p></article>
        <article><span className="feature-num">03 / CONTROL</span><div className="feature-glyph">✓</div><h3>{t.cash}</h3><p>Count notes, match the handover, and require owner approval before cash is cleared.</p></article>
      </div></section>
      <section id="how" className="how-band"><div className="wrap how-layout"><div><p className="eyebrow">THE SIMPLE WAY</p><h2>{lang==='ta'?'மூன்று எளிய படிகள்':'Three steps. No confusion.'}</h2><p>Large buttons, readable Tamil labels, and clear next actions. Designed for workers using a phone during deliveries.</p><a className="button primary-button" href="/app">{t.enter} ↗</a></div>
      <div className="how-list"><div><b>1</b><span><strong>Choose your task</strong><small>Collection, dues, cash or an invoice</small></span></div><div><b>2</b><span><strong>Enter or scan the details</strong><small>Only the fields needed for that task</small></span></div><div><b>3</b><span><strong>Check and save</strong><small>Get a clear status and receipt</small></span></div></div></div></section>
      <section id="why" className="wrap trust-section"><div><p className="eyebrow">PURPOSE BUILT</p><h2>For shops, routes and traders around Dharmapuri.</h2><p>From Bommidi to Harur, the software follows how collections and deliveries actually happen. It does not turn a payment screenshot into bank clearance or an OCR guess into a posted invoice.</p></div><div className="trust-card"><span>BADRI PRINCIPLE</span><strong>People verify.<br/>Software remembers.</strong><p>Documents are evidence. The owner remains in control of approval.</p></div></section>
    </main>
    <footer className="public-footer"><div className="wrap"><Brand dark/><div><a href="/app">Portal sign in ↗</a><span>Badri TradeFlow · Dharmapuri, Tamil Nadu</span></div></div></footer>
  </div>;
}

function App() {
  const [lang, setLang] = useState<Lang>('ta');
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [tab, setTab] = useState<Tab>('home');
  const [notification, setNotification] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [shops, setShops] = useState<Retailer[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [cashHandovers, setCashHandovers] = useState<CashHandover[]>([]);
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [shop, setShop] = useState('');
  const [bill, setBill] = useState('');
  const [legacy, setLegacy] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('Cash');
  const [shopName, setShopName] = useState('');
  const [beat, setBeat] = useState('');
  const [opening, setOpening] = useState('0');
  const [billNumber, setBillNumber] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [dueDate, setDueDate] = useState(indiaDate());
  const [cashDate, setCashDate] = useState(indiaDate());
  const [denominations, setDenominations] = useState<Record<number, number>>({});
  const [cashReason, setCashReason] = useState('');
  const [reviewReason, setReviewReason] = useState('');
  const [fileType, setFileType] = useState('CollectionSheet');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<string | null>(null);
  const [ocr, setOcr] = useState<OcrResult | null>(null);
  const [chatText, setChatText] = useState('');
  const [chat, setChat] = useState<{ who: 'user' | 'ai'; text: string }[]>([]);
  const t = translate[lang];
  const canManage = session?.role === 'Owner' || session?.role === 'Accounts';
  const isOwner = session?.role === 'Owner';
  const note = (text: string, error = false) => setNotification({ text, error });
  const selectedDocRecord = docs.find(d => d.id === selectedDoc);
  const refresh = async () => {
    try {
      const [s, b, d, c, cash, documents] = await Promise.all([
        send<Retailer[]>('/api/v1/retailers'), send<Bill[]>('/api/v1/bills'),
        send<Balance[]>('/api/v1/receivables'), send<Collection[]>('/api/v1/collections'),
        canManage ? send<CashHandover[]>('/api/v1/cash-handovers') : Promise.resolve([]),
        send<DocumentRecord[]>('/api/v1/documents')
      ]);
      setShops(s); setBills(b); setBalances(d); setCollections(c); setCashHandovers(cash); setDocs(documents);
      setShop(current => current || s[0]?.id || '');
    } catch (e) { note((e as Error).message, true); }
  };
  useEffect(() => {
    send<Session>('/auth/me').then(setSession).catch(() => {}).finally(() => setChecking(false));
  }, []);
  useEffect(() => {
    if (!session) return;
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [session]);
  async function perform(task: () => Promise<void>) {
    setBusy(true); setNotification(null);
    try { await task(); } catch (e) { note((e as Error).message, true); }
    finally { setBusy(false); }
  }
  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    await perform(async () => {
      const s = await send<Session>('/auth/login', 'POST', { username, password });
      setSession(s); setPassword(''); setTab('home');
    });
  };
  const logout = () => void perform(async () => {
    await send('/auth/logout', 'POST');
    setSession(null); setShops([]); setBalances([]); setCollections([]); setDocs([]); setChat([]); setTab('home');
  });
  const recordPayment = () => void perform(async () => {
    if (!shop || Number(amount) <= 0 || (!bill && !legacy.trim())) throw Error('Choose a shop, bill number and amount.');
    await send('/api/v1/collections', 'POST', {
      retailerId: shop, billId: bill || null, legacyBillNo: bill ? null : legacy.trim(),
      amount: Number(amount), mode, bankReference: null
    });
    note('Receipt saved. Cash / bank clearance may still be pending.');
    setAmount(''); setLegacy(''); await refresh();
  });
  const addShop = () => void perform(async () => {
    await send('/api/v1/retailers', 'POST', { name: shopName, beat, unspecifiedOpeningDue: Number(opening) });
    note('Shop saved. Old balance remains unverified.'); setShopName(''); setOpening('0'); await refresh();
  });
  const addBill = () => void perform(async () => {
    await send('/api/v1/opening-bills', 'POST', { retailerId: shop, billNo: billNumber, amount: Number(billAmount), dueDate });
    note('Bill saved.'); setBillNumber(''); setBillAmount(''); await refresh();
  });
  const submitCash = () => void perform(async () => {
    const result = await send<{difference: number}>('/api/v1/cash-handovers', 'POST', {
      date: cashDate, denominations, reason: cashReason || null
    });
    note('Cash sent to owner. Difference: ' + money(result.difference));
    await refresh();
  });
  const approveCash = (id: string) => void perform(async () => {
    await send('/api/v1/cash-handovers/' + id + '/approve', 'POST', { reviewReason: reviewReason || null });
    note('Cash handover approved and related cash receipts cleared.'); await refresh();
  });
  const upload = () => void perform(async () => {
    if (!selectedFile) throw Error('Choose your PDF or photo.');
    const form = new FormData(); form.append('type', fileType); form.append('file', selectedFile);
    const result = await send<{ id: string; ocrStatus: string; ocrError?: string }>('/api/v1/documents/upload', 'POST', form);
    note(result.ocrStatus === 'completed' ? 'Document saved. Please review extracted details.' :
      'Original file saved. OCR: ' + result.ocrStatus + (result.ocrError ? '. ' + result.ocrError : ''));
    setSelectedFile(null); await refresh(); await viewDocument(result.id);
  });
  const viewDocument = async (id: string) => {
    setSelectedDoc(id); setOcr(null);
    try { setOcr(await send<OcrResult>('/api/v1/documents/' + id + '/ocr')); }
    catch (e) { note((e as Error).message, true); }
  };
  const retryOcr = (id: string) => void perform(async () => {
    const result = await send<{ ocrStatus: string; ocrError?: string }>(
      '/api/v1/documents/' + id + '/retry-ocr', 'POST');
    note(result.ocrStatus === 'completed' ? 'OCR finished. Please check the original document.' :
      'OCR status: ' + result.ocrStatus + (result.ocrError ? '. ' + result.ocrError : ''));
    await viewDocument(id); await refresh();
  });
  const review = (id: string, accept: boolean) => void perform(async () => {
    await send('/api/v1/documents/' + id + '/decision', 'POST', { accept, reason: reviewReason.trim() });
    note(accept ? 'Document verified. No stock or money was automatically changed.' : 'Document rejected.');
    setReviewReason(''); await refresh();
  });
  const askAi = () => void perform(async () => {
    const question = chatText.trim(); if (!question) return;
    setChat(old => [...old, { who: 'user', text: question }]); setChatText('');
    const result = await send<{answer: string}>('/api/v1/ai/chat', 'POST', { message: question, language: lang });
    setChat(old => [...old, { who: 'ai', text: result.answer || 'No answer returned.' }]);
  });
  const totalDue = balances.reduce((sum, b) => sum + b.due, 0);
  const totalPending = balances.reduce((sum, b) => sum + b.pending, 0);
  const counted = Object.entries(denominations).reduce((sum, [denom, count]) => sum + Number(denom) * Number(count), 0);
  const tabs: { key: Tab; icon: string; label: string }[] = [
    { key: 'home', icon: '⌂', label: t.home }, { key: 'collect', icon: '₹', label: t.collect },
    { key: 'shops', icon: '▦', label: t.shops }, { key: 'cash', icon: '◉', label: t.cash },
    { key: 'documents', icon: '▤', label: t.documents }, { key: 'help', icon: '?', label: t.help }
  ];
  if (checking) return <div className="full-loading" role="status">{t.processing}</div>;
  if (!session) return <div className="login-page"><div className="login-top"><a href="/" className="plain-link">← {t.back}</a><button className="language" onClick={()=>setLang(lang==='ta'?'en':'ta')}>{t.lang}</button></div><div className="login-card">
    <Brand/><span className="login-kicker">SECURE WORKSPACE</span><h1>{t.login}</h1><p>{t.loginHint}</p>
    <form onSubmit={login}><label>{t.user}<input autoComplete="username" required value={username} onChange={e=>setUsername(e.target.value)} placeholder="owner / accounts / salesman"/></label>
    <label>{t.password}<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} /></label>
    <button className="button primary-button" disabled={busy} type="submit">{busy?t.processing:t.login+' →'}</button></form>
    {notification && <p className="notice error" role="alert">{notification.text}</p>}<small>🔒 {t.security}</small>
  </div></div>;
  return <div className="portal-shell">
    <aside className="portal-sidebar"><a href="/" className="logo-link"><Brand dark/></a><div className="sidebar-label">YOUR WORK / உங்கள் வேலை</div>
      <nav className="portal-nav">{tabs.map(item=><button key={item.key} className={tab===item.key?'active':''} onClick={()=>{setTab(item.key);setNotification(null);}}><span>{item.icon}</span>{item.label}</button>)}</nav>
      <div className="sidebar-bottom"><span className="role-tag">{session.role}</span><b>{session.username}</b><button onClick={logout}>↗ {t.logout}</button></div>
    </aside>
    <div className="portal-content"><header className="portal-header"><div><small>BADRI / WORKSPACE</small><h2>{tabs.find(x=>x.key===tab)?.label}</h2></div><div><button className="language" onClick={()=>setLang(lang==='ta'?'en':'ta')}>{t.lang}</button><span className="header-account">{session.username} · {session.role}</span></div></header>
      <div className="portal-body">{notification&&<div className={'notice '+(notification.error?'error':'success')} role="status">{notification.text}<button onClick={()=>setNotification(null)} aria-label="Dismiss">×</button></div>}
      {tab==='home'&&<><div className="welcome-panel"><div><p className="eyebrow">GOOD WORK STARTS HERE</p><h1>{t.welcome}</h1><p>Choose one job. We will show only what you need.</p></div><span className="welcome-mark">₹</span></div>
        <div className="home-actions"><button onClick={()=>setTab('collect')}><span className="action-icon">₹</span><small>01 / COLLECTION</small><strong>{t.collect}</strong><em>→</em></button>
        <button onClick={()=>setTab('documents')}><span className="action-icon">▤</span><small>02 / DOCUMENT</small><strong>{t.documents}</strong><em>→</em></button>
        <button onClick={()=>setTab('cash')}><span className="action-icon">◉</span><small>03 / HANDOVER</small><strong>{t.cash}</strong><em>→</em></button></div>
        <div className="stat-grid"><div><small>{t.totalDue}</small><strong>{money(totalDue)}</strong><span>Only cleared, allocated receipts reduce bills</span></div><div><small>{t.pending}</small><strong>{money(totalPending)}</strong><span>Requires handover / bank evidence</span></div><div><small>{t.retailerCount}</small><strong>{shops.length}</strong><span>All shops in your business</span></div></div>
        <section className="card"><div className="card-top"><h3>{t.received}</h3><span>{collections.length} {t.allReceipts}</span></div>{collections.slice(0,5).map(c=><div className="list-row" key={c.id}><div><strong>{shops.find(s=>s.id===c.retailerId)?.name||c.id.slice(0,8)}</strong><small>{c.mode} · {c.state}</small></div><b>{money(c.amount)}</b><a href={'/api/v1/collections/'+c.id+'/receipt.pdf'} target="_blank" rel="noreferrer" className="outline-link">{t.download} ↗</a></div>)}{!collections.length&&<p className="empty">{t.noData}</p>}</section></>}
      {tab==='collect'&&<><div className="page-intro"><h1>{t.collect}</h1><p>1. Choose shop → 2. Enter payment → 3. Save receipt</p></div><section className="card"><div className="step"><b>01</b><span>{t.shop}</span></div><div className="form-grid"><label>{t.shop}<select value={shop} onChange={e=>{setShop(e.target.value);setBill('');}}><option value="">— Select —</option>{shops.map(s=><option key={s.id} value={s.id}>{s.name} · {s.beat}</option>)}</select></label><label>{t.bill}<select value={bill} onChange={e=>setBill(e.target.value)}><option value="">Old / unmatched bill</option>{bills.filter(x=>x.retailerId===shop).map(b=><option key={b.id} value={b.id}>{b.billNo} · {money(b.amount)}</option>)}</select></label>{!bill&&<label className="full">{t.oldBill}<input value={legacy} onChange={e=>setLegacy(e.target.value)} placeholder="e.g. INV-204" /><small>{t.billHint}</small></label>}</div><div className="step"><b>02</b><span>{t.amount}</span></div><div className="form-grid"><label>{t.amount} (₹)<input className="amount-input" type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="500.00"/></label><label>{t.method}<select value={mode} onChange={e=>setMode(e.target.value)}><option value="Cash">Cash / ரொக்கம்</option><option value="Upi">UPI</option><option value="Bank">Bank transfer</option><option value="Cheque">Cheque</option></select></label></div><div className="form-footer"><span>ⓘ Receipt stays pending until money is verified or handed over.</span><button className="button primary-button" onClick={recordPayment} disabled={busy||!shop||Number(amount)<=0||(!bill&&!legacy.trim())}>{busy?t.processing:t.save+' →'}</button></div></section></>}
      {tab==='shops'&&<><div className="page-intro"><h1>{t.shops}</h1><p>See each shop's open balance. Old balances are not yet proven invoices.</p></div><section className="card"><div className="card-top"><h3>{t.totalDue}</h3><strong className="total-text">{money(totalDue)}</strong></div>{balances.map(b=><div className="list-row" key={b.id}><div><strong>{b.name}</strong><small>{b.beat}</small></div><b>{money(b.due)}</b><small>{money(b.pending)} pending</small></div>)}{!balances.length&&<p className="empty">{t.noData}</p>}</section>
        {canManage&&<div className="two-cards"><section className="card"><h3>{t.addShop}</h3><div className="stack-form"><label>{t.shopName}<input value={shopName} onChange={e=>setShopName(e.target.value)} placeholder="e.g. Murugan Stores"/></label><label>{t.beat}<input value={beat} onChange={e=>setBeat(e.target.value)} placeholder="e.g. Bommidi"/></label><label>{t.opening}<input type="number" step="0.01" min="0" value={opening} onChange={e=>setOpening(e.target.value)}/></label><button className="button primary-button" disabled={busy||!shopName.trim()||!beat.trim()} onClick={addShop}>{t.addShop} →</button></div></section>
        <section className="card"><h3>{t.newBill}</h3><div className="stack-form"><label>{t.shop}<select value={shop} onChange={e=>setShop(e.target.value)}><option value="">— Select —</option>{shops.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>{t.billNo}<input value={billNumber} onChange={e=>setBillNumber(e.target.value)}/></label><label>{t.amount}<input type="number" min="0.01" step="0.01" value={billAmount} onChange={e=>setBillAmount(e.target.value)}/></label><label>{t.dueDate}<input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label><button className="button primary-button" disabled={busy||!billNumber||!shop||Number(billAmount)<=0} onClick={addBill}>{t.newBill} →</button></div></section></div>}</>}
      {tab==='cash'&&<><div className="page-intro"><h1>{t.cash}</h1><p>{t.cashHint}</p></div><section className="card"><div className="form-grid"><label>{t.businessDate}<input type="date" value={cashDate} onChange={e=>setCashDate(e.target.value)}/></label></div><h3>Count each note / நோட்டுகளை எண்ணவும்</h3><div className="denominations">{[500,200,100,50,20,10,5,2,1].map(rupees=><label key={rupees}><span>₹ {rupees}</span><input type="number" inputMode="numeric" min="0" value={denominations[rupees]??0} onChange={e=>setDenominations(old=>({...old,[rupees]:Math.max(0,Number(e.target.value))}))}/></label>)}</div><div className="count-total"><span>{t.counted}</span><strong>{money(counted)}</strong></div><label className="wide-label">{t.difference}<textarea rows={2} value={cashReason} onChange={e=>setCashReason(e.target.value)}/></label><div className="form-footer"><span>Owner approval required before receipts become cleared.</span><button className="button primary-button" disabled={busy} onClick={submitCash}>{t.submit} →</button></div></section>
        {canManage&&<section className="card"><h3>Handovers to review</h3>{cashHandovers.map(h=><div className="handover" key={h.id}><div><strong>{h.salesmanId} · {h.date}</strong><small>Expected {money(h.expected)} · Counted {money(h.counted)} · Difference {money(h.difference)} · {h.status}</small></div>{isOwner&&h.status==='Submitted'&&<div className="handover-actions"><input placeholder={t.reviewNote} value={reviewReason} onChange={e=>setReviewReason(e.target.value)}/><button className="button small-button" disabled={busy||(h.difference!==0&&!reviewReason.trim())} onClick={()=>approveCash(h.id)}>{t.approve}</button></div>}</div>)}{!cashHandovers.length&&<p className="empty">{t.noData}</p>}</section>}</>}
      {tab==='documents'&&<><div className="page-intro"><h1>{t.documents}</h1><p>Upload the original file → read OCR result → check it yourself.</p></div><section className="card"><h3>{t.upload}</h3><div className="upload-grid"><label>{t.billTypes}<select value={fileType} onChange={e=>setFileType(e.target.value)}><option value="CollectionSheet">{t.collectionSheet}</option><option value="DeliverySheet">{t.delivery}</option>{canManage&&<option value="SupplierInvoice">{t.supplier}</option>}</select></label><label className="file-picker">{t.choose}<input type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" onChange={e=>setSelectedFile(e.target.files?.[0]??null)}/><small>{selectedFile?.name||'PDF / JPG / PNG · Max 15 MB'}</small></label></div><div className="form-footer"><span>Stored privately for your business.</span><button className="button primary-button" onClick={upload} disabled={busy||!selectedFile}>{busy?t.processing:'Upload & process →'}</button></div></section>
        <div className="two-cards document-layout"><section className="card"><h3>Documents</h3>{docs.map(d=><button key={d.id} className={'document-item '+(selectedDoc===d.id?'selected':'')} onClick={()=>void viewDocument(d.id)}><span className="doc-icon">▤</span><span><b>{d.filename}</b><small>{d.type} · {d.state}</small></span><i>→</i></button>)}{!docs.length&&<p className="empty">{t.emptyDocs}</p>}</section>
        <section className="card"><h3>{t.review}</h3>{selectedDocRecord?<><div className="document-actions"><span className="status-pill">{selectedDocRecord.state}</span><a className="outline-link" href={'/api/v1/documents/'+selectedDoc+'/file'} target="_blank" rel="noreferrer">{t.openOriginal} ↗</a></div><div className="ocr-summary"><small>OCR: {ocr?.status||'Loading…'}</small>{ocr?.error&&<p className="inline-warning">{ocr.error}</p>}{ocr&&ocr.status!=='completed'&&<button className="button outline-button" disabled={busy} onClick={()=>retryOcr(selectedDoc!)}>Retry OCR ↻</button>}{ocr?.fields&&<div className="ocr-fields"><h4>{t.field}</h4>{Object.entries(ocr.fields).map(([field, value])=><div key={field}><b>{field.replace(/([A-Z])/g,' $1')}</b><span>{value?.content||value?.valueString||value?.valueNumber||value?.valueCurrency?.amount||'—'}</span></div>)}</div>}<pre>{ocr?.text||'No extracted text. Review the original PDF manually.'}</pre></div><p className="soft-note">{t.docsNote}</p>{canManage&&selectedDocRecord.state!=='Verified'&&selectedDocRecord.state!=='Rejected'&&<div className="review-controls"><label>{t.reviewNote}<textarea rows={2} value={reviewReason} onChange={e=>setReviewReason(e.target.value)}/></label><div><button disabled={busy||!reviewReason.trim()} onClick={()=>review(selectedDoc!,true)} className="button primary-button">{t.accept}</button><button disabled={busy||!reviewReason.trim()} onClick={()=>review(selectedDoc!,false)} className="button outline-button">{t.reject}</button></div></div>}</>:<p className="empty">Select a document to view its real OCR result and original PDF.</p>}</section></div></>}
      {tab==='help'&&<><div className="page-intro"><h1>{t.chatbot}</h1><p>Ask in Tamil or English. The assistant explains steps; it cannot approve money or bills.</p></div><section className="card chat-card"><div className="chat-intro"><span className="chat-avatar">B</span><div><strong>Badri Assistant</strong><small>AI-powered help · English / தமிழ்</small></div></div><div className="chat-feed" aria-live="polite">{!chat.length&&<div className="chat-starter"><p>உங்களுக்கு என்ன உதவி வேண்டும்?</p><button onClick={()=>setChatText('ஒரு கடையில் பணம் வசூல் செய்வது எப்படி?')}>வசூல் செய்வது எப்படி? →</button><button onClick={()=>setChatText('How can I verify a PDF invoice?')}>How to check a scanned bill? →</button></div>}{chat.map((item,index)=><div className={'chat-bubble '+item.who} key={index}>{item.text}</div>)}</div><form className="chat-form" onSubmit={e=>{e.preventDefault();askAi();}}><input maxLength={600} value={chatText} placeholder={t.aiPlaceholder} onChange={e=>setChatText(e.target.value)}/><button className="button primary-button" type="submit" disabled={busy||!chatText.trim()}>{busy?t.processing:t.send+' →'}</button></form></section></>}
      </div>
    </div>
  </div>;
}

const root = document.getElementById('root');
if (!root) throw new Error('Application root not found');
createRoot(root).render(<React.StrictMode>{window.location.pathname === '/' ? <PublicSite /> : <App />}</React.StrictMode>);
