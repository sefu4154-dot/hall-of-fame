import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import cityData from './cities-ro.json';
import {
  Crown, Compass, Trophy, Search, UserRound, LogIn, LogOut, MapPin,
  Check, X, Eye, Menu, Sparkles, ShieldAlert, LoaderCircle, ChevronRight, Ban, EyeOff,
  ArrowLeft, Copy, Shield, Users, Flag, RotateCcw, RefreshCw, Instagram, Swords, QrCode, Download, Coins, ShoppingBag, Palette, Image as ImageIcon, WandSparkles, Package, History, Gem
} from 'lucide-react';
import './styles.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey && !supabaseUrl.includes('YOUR_PROJECT')
  ? createClient(supabaseUrl, supabaseKey) : null;

const initials = s => (s || '?').split(' ').map(x => x[0]).slice(0,2).join('').toUpperCase();
const battleCountdownText = (deadline, now, showDays) => {
  const total = Math.max(0, Math.floor((Date.parse(deadline) - now) / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return showDays ? `${days} zile · ${hours} ore · ${minutes} minute` : `${hours} ore · ${minutes} minute · ${seconds} secunde`;
};
const getRank = p => p?.rank_override || (Number(p?.known_count || 0) >= 500 ? 'KNOWN' : Number(p?.known_count || 0) >= 100 ? 'NOTABLE' : 'NOTICED');
function RankBadge({ person }) {
  const rank = getRank(person);
  return <span className={`rank-badge rank-${rank.toLowerCase()}`}><span className="rank-dot"/>{rank}</span>;
}
function ClanTag({ person }) { return person?.clan_tag ? <span className="clan-tag">[{person.clan_tag}]</span> : null; }
function StaffBadge({ person }) {
  return person?.is_staff && !person?.is_founder && !person?.is_cofounder ? <span className="staff-badge"><span className="staff-dot"/>STAFF</span> : null;
}
function VerifiedBadge({ person }) { return person?.is_verified ? <span className="verified-check" title="Cont verificat de fondator" aria-label="Cont verificat"><Check size={13}/></span> : null; }
function FounderBadge({ person }) {
  return person?.is_founder ? <span className="founder-badge"><Crown size={10}/>FONDATOR</span> : null;
}
function CofounderBadge({ person }) {
  return person?.is_cofounder ? <span className="cofounder-badge">CO-FONDATOR</span> : null;
}
function SupporterBadge({ person }) {
  return person?.is_supporter ? <span className="supporter-badge"><Sparkles size={10}/>SUSȚINĂTOR</span> : null;
}
function TournamentAwardBadge({ badgeName }) {
  return badgeName ? <span className="rank-badge rank-known"><span className="rank-dot"/>{badgeName}</span> : null;
}
function InstagramHandle({ username }) {
  return <span className="instagram-handle"><span className="instagram-icon"><Instagram size={11}/></span>@{username}</span>;
}
function LeaderboardPosition({ person, className = '' }) {
  return Number(person?.leaderboard_position) > 0
    ? <span className={`leaderboard-position ${className}`}>TOP #{person.leaderboard_position}</span>
    : null;
}
function BattleOption({ person, disabled, onVote }) {
  const image = person?.avatar_url || person?.avatar;
  return <button className="battle-option" disabled={disabled} onClick={onVote}>
    {image ? <img src={image} alt={person.display_name} loading="lazy" decoding="async"/> : <div className="battle-avatar">{initials(person?.display_name)}</div>}
    <span className="battle-person-name">{person.display_name}</span>
    <InstagramHandle username={person.username}/>
    <span className="battle-person-city"><MapPin size={13}/>{person.city}</span>
    <span className="battle-person-badges"><RankBadge person={person}/><FounderBadge person={person}/><CofounderBadge person={person}/><SupporterBadge person={person}/><StaffBadge person={person}/></span>
    <span className="battle-vote-label">Votează această persoană</span>
  </button>;
}


function RankProgress({ person }) {
  const rank=getRank(person);
  const known=Number(person?.known_count||0);
  const next=rank==='NOTICED'?{name:'NOTABLE',threshold:100,start:0}:rank==='NOTABLE'?{name:'KNOWN',threshold:500,start:100}:null;
  const progress=next?Math.max(0,Math.min(100,((known-next.start)/(next.threshold-next.start))*100)):100;
  const remaining=next?Math.max(0,next.threshold-known):0;
  return <section className="rank-progress"><div className="rank-progress-heading"><span>RANK</span><RankBadge person={person}/></div>{next?<><div className="rank-progress-label"><span>Progres până la {next.name}</span><strong>{known} / {next.threshold}</strong></div><div className="rank-progress-track"><div style={{width:`${progress}%`}}/></div><p>Mai ai {remaining} voturi „Cunoscut” până la următorul rank.</p></>:<p className="rank-max-message">Ai atins rankul maxim.</p>}</section>;
}


function HofStore({ session, profile }) {
 const [items,setItems]=useState([]),[balance,setBalance]=useState(0),[inventory,setInventory]=useState([]),[transactions,setTransactions]=useState([]),[customization,setCustomization]=useState(null),[tab,setTab]=useState('store'),[category,setCategory]=useState('all'),[search,setSearch]=useState(''),[rarity,setRarity]=useState('all'),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[loading,setLoading]=useState(true);
 const ownedIds=new Set(inventory.map(x=>x.cosmetic_id));
 const refresh=async()=>{
  if(!supabase){setLoading(false);setMessage('Magazinul nu este configurat momentan.');return;}
  setLoading(true);
  const catalogPromise=supabase.from('hof_cosmetics').select('*').eq('is_active',true).order('price_coins');
  const [catalog,wallet,owned,ledger,custom]=await Promise.all([
   catalogPromise,
   session?.user?.id?supabase.rpc('hof_get_wallet'):Promise.resolve({data:null,error:null}),
   session?.user?.id?supabase.from('hof_inventory').select('id,cosmetic_id,acquired_at,hof_cosmetics(*)').eq('user_id',session.user.id).order('acquired_at',{ascending:false}):Promise.resolve({data:[],error:null}),
   session?.user?.id?supabase.from('hof_coin_transactions').select('*').eq('user_id',session.user.id).order('created_at',{ascending:false}).limit(30):Promise.resolve({data:[],error:null}),
   session?.user?.id?supabase.from('hof_profile_customizations').select('*').eq('user_id',session.user.id).maybeSingle():Promise.resolve({data:null,error:null})
  ]);
  if(!catalog.error)setItems(catalog.data||[]);else setMessage('Magazinul nu s-a putut încărca. Încearcă din nou.');
  if(!wallet.error)setBalance(Number(wallet.data?.[0]?.balance||0));
  if(!owned.error)setInventory((owned.data||[]).filter(x=>x.hof_cosmetics).map(x=>({cosmetic_id:x.cosmetic_id,acquired_at:x.acquired_at,item:x.hof_cosmetics})));
  if(!ledger.error)setTransactions(ledger.data||[]);
  if(!custom.error)setCustomization(custom.data||null);
  setLoading(false);
 };
 useEffect(()=>{refresh();},[session?.user?.id]);
 const buy=async item=>{
  if(!session){setMessage('Conectează-te pentru a cumpăra obiecte.');return;}
  if(ownedIds.has(item.id)){setMessage('Obiectul este deja în inventarul tău.');return;}
  if(balance<Number(item.price_coins)){setMessage('Nu ai suficiente HOF Coins pentru acest obiect.');return;}
  setBusy(true);setMessage('');
  const {data,error}=await supabase.rpc('hof_purchase_cosmetic',{p_cosmetic_id:item.id});
  setBusy(false);
  if(error){setMessage(error.message||'Cumpărarea nu a reușit.');return;}
  const result=Array.isArray(data)?data[0]:data;
  if(result?.success){setMessage('Cumpărare reușită! Obiectul a fost adăugat în inventar.');await refresh();}
  else{setMessage(result?.message||'Cumpărarea nu a putut fi finalizată.');if(result?.new_balance!==undefined)setBalance(Number(result.new_balance));}
 };
 const equip=async item=>{
  if(!session){setMessage('Conectează-te pentru a echipa obiecte.');return;}
  setBusy(true);setMessage('');
  const {error}=await supabase.rpc('hof_equip_cosmetic',{p_cosmetic_id:item.id});
  setBusy(false);
  if(error){setMessage(error.message||'Nu am putut echipa obiectul.');return;}
  setMessage('Obiect echipat pe profil!');await refresh();
 };
 const unequip=async category=>{
  setBusy(true);setMessage('');
  const {error}=await supabase.rpc('hof_unequip_cosmetic',{p_category:category});
  setBusy(false);
  if(error){setMessage(error.message||'Nu am putut elimina obiectul.');return;}
  setMessage('Obiectul a fost eliminat de pe profil.');await refresh();
 };
 const categories=[['all','Toate'],['frame','Rame'],['banner','Bannere'],['effect','Efecte'],['title','Titluri']];
 const filtered=items.filter(x=>(category==='all'||x.category===category)&&(rarity==='all'||x.rarity===rarity)&&(`${x.name} ${x.description||''}`.toLowerCase().includes(search.toLowerCase())));
 const iconFor=x=>x.category==='frame'?<Gem/>:x.category==='banner'?<ImageIcon/>:x.category==='effect'?<WandSparkles/>:<Gem/>;
 const equippedField={frame:'selected_frame_id',banner:'selected_banner_id',effect:'selected_effect_id',title:'selected_title_id'};
 const isEquipped=item=>customization?.[equippedField[item.category]]===item.id;
 return <section className="content-page hof-store-page">
  <div className="hof-store-hero"><div className="eyebrow"><span className="live-dot"/> HOF ECONOMY</div><h1>HOF <span>Store.</span></h1><p>Personalizează-ți profilul. Colecționează obiecte. Construiește-ți identitatea.</p>
   <div className="hof-wallet-card"><div><small>PORTOFELUL TĂU</small><strong><Coins size={27}/> {session?balance.toLocaleString('ro-RO'):'—'} <span>HC</span></strong><em>HOF COINS</em></div><div className="hof-wallet-actions"><button onClick={()=>setTab('history')}><History size={15}/> Istoric</button><button onClick={()=>setTab('inventory')}><Package size={15}/> Inventar</button></div></div>
   {!session?<div className="hof-store-note">Conectează-te pentru a cumpăra, echipa și păstra obiectele tale.</div>:<div className="hof-store-note"><Coins size={15}/> HOF Coins sunt moneda comunității. Soldul și tranzacțiile sunt sincronizate cu contul tău.</div>}
  </div>
  <div className="hof-store-tabs"><button className={tab==='store'?'active':''} onClick={()=>setTab('store')}><ShoppingBag size={16}/> Magazin <span>{items.length}</span></button><button className={tab==='inventory'?'active':''} onClick={()=>setTab('inventory')}><Package size={16}/> Inventar <span>{inventory.length}</span></button><button className={tab==='history'?'active':''} onClick={()=>setTab('history')}><History size={16}/> Istoric</button></div>
  {message&&<div className="hof-store-message" role="status">{message}</div>}
  {loading?<div className="empty-state"><LoaderCircle className="spin"/> Se încarcă HOF Store...</div>:tab==='store'?<>
   <div className="hof-store-toolbar"><label className="hof-store-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Caută rame, bannere, efecte..."/></label><select value={rarity} onChange={e=>setRarity(e.target.value)}><option value="all">Toate raritățile</option><option value="common">Common</option><option value="rare">Rare</option><option value="epic">Epic</option><option value="legendary">Legendary</option><option value="exclusive">Exclusive</option></select></div>
   <div className="hof-category-filter">{categories.map(([key,label])=><button key={key} className={category===key?'active':''} onClick={()=>setCategory(key)}>{label}</button>)}</div>
   <div className="hof-store-section-head"><div><small>COLECȚIA HOF</small><h2>Găsește-ți stilul.</h2></div><span>{filtered.length} obiecte</span></div>
   {filtered.length?<div className="hof-cosmetic-grid">{filtered.map(item=><article className="hof-cosmetic-card" key={item.id}>
    <div className={'hof-cosmetic-preview hof-rarity-'+(item.rarity||'common')}><div className={`hof-cosmetic-art hof-art-${item.category} hof-art-${item.category}-${item.asset_key}`}><span className="hof-art-symbol">{iconFor(item)}</span><span className="hof-art-glow"/><span className="hof-art-detail"/></div><span className="hof-rarity-label">{item.rarity||'common'}</span></div>
    <div className="hof-cosmetic-copy"><small>{item.category.toUpperCase()}</small><h3>{item.name}</h3><p>{item.description}</p></div>
    <div className="hof-cosmetic-buy"><strong><Coins size={16}/> {Number(item.price_coins).toLocaleString('ro-RO')} HC</strong><div className="hof-cosmetic-actions">{ownedIds.has(item.id)?<button className="hof-owned-button" disabled>{isEquipped(item)?'Echipat':'Deținut'}</button>:<button className="primary-button" disabled={busy||!session||balance<Number(item.price_coins)} onClick={()=>buy(item)}>{!session?'Conectează-te':balance<Number(item.price_coins)?'Coins insuficiente':'Cumpără'}</button>}</div></div>
   </article>)}</div>:<div className="empty-state">Nu există obiecte pentru filtrele selectate.</div>}
  </>:tab==='inventory'?<><div className="hof-store-section-head"><div><small>COLECȚIA TA</small><h2>Inventarul meu.</h2></div><span>{inventory.length} obiecte</span></div>{!session?<div className="empty-state">Conectează-te pentru a-ți vedea inventarul.</div>:inventory.length?<div className="hof-inventory-list">{inventory.map(({item,cosmetic_id,acquired_at})=><article className="hof-inventory-item" key={cosmetic_id}><div className="hof-inventory-icon">{iconFor(item)}</div><div><b>{item.name}</b><small>{item.category} · {item.rarity} · Obținut {new Date(acquired_at).toLocaleDateString('ro-RO')}</small></div>{isEquipped(item)?<button className="hof-owned-button" disabled={busy} onClick={()=>unequip(item.category)}>Elimină</button>:<button className="primary-button" disabled={busy} onClick={()=>equip(item)}>Echipează</button>}</article>)}</div>:<div className="empty-state">Inventarul este gol. Alege un obiect din magazin pentru a începe colecția.</div>}</>:<div className="hof-ledger">{!session?<div className="empty-state">Conectează-te pentru a vedea istoricul tranzacțiilor.</div>:transactions.length?transactions.map(tx=><article key={tx.id}><div><b>{tx.description||'Tranzacție HOF'}</b><small>{new Date(tx.created_at).toLocaleString('ro-RO')}</small></div><strong className={tx.amount<0?'negative':''}>{tx.amount>0?'+':''}{Number(tx.amount).toLocaleString('ro-RO')} HC</strong></article>):<div className="empty-state">Nu există tranzacții încă.</div>}</div>}

 </section>;
}


function ProfileCosmeticLayer({ person }) {
 const [skin,setSkin]=useState(null);
 useEffect(()=>{let live=true;if(!person?.id){setSkin(null);return;}supabase.from('hof_profile_customizations').select('selected_frame_id,selected_banner_id,selected_effect_id,selected_title_id').eq('user_id',person.id).maybeSingle().then(async({data})=>{if(!live||!data){setSkin(null);return;}const ids=[data.selected_frame_id,data.selected_banner_id,data.selected_effect_id,data.selected_title_id].filter(Boolean);if(!ids.length){setSkin(null);return;}const {data:items}=await supabase.from('hof_cosmetics').select('id,slug,name,category,asset_key,rarity').in('id',ids);if(live)setSkin({...data,items:items||[]});});return()=>{live=false;};},[person?.id]);
 if(!skin)return null;
 const get=category=>skin.items.find(x=>x.category===category);
 const frame=get('frame'),banner=get('banner'),effect=get('effect'),title=get('title');
 return <><div className={'hof-live-banner '+(banner?'banner-'+banner.asset_key:'')}/>{frame&&<div className={'hof-live-frame frame-'+frame.asset_key} aria-hidden="true"/>}{effect&&<div className={'hof-live-effect effect-'+effect.asset_key} aria-hidden="true"/>}{title&&<div className="hof-live-title">{title.name}</div>}</>;
}

function ProfileCosmeticEditor({ session }) {
 const [owned,setOwned]=useState([]),[selected,setSelected]=useState({}),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
 useEffect(()=>{let live=true;(async()=>{if(!session?.user?.id)return;const [inv,custom]=await Promise.all([supabase.from('hof_inventory').select('cosmetic_id,hof_cosmetics(id,name,category,asset_key,rarity)').eq('user_id',session.user.id),supabase.from('hof_profile_customizations').select('*').eq('user_id',session.user.id).maybeSingle()]);if(!live)return;setOwned((inv.data||[]).filter(x=>x.hof_cosmetics).map(x=>x.hof_cosmetics));setSelected(custom.data||{});})();return()=>{live=false;};},[session?.user?.id]);
 const labels=[['frame','Ramă','selected_frame_id'],['banner','Banner','selected_banner_id'],['effect','Efect','selected_effect_id'],['title','Titlu','selected_title_id']];
 const change=async(category,field,value)=>{setBusy(true);setMsg('');const result=value?await supabase.rpc('hof_equip_cosmetic',{p_cosmetic_id:value}):await supabase.rpc('hof_unequip_cosmetic',{p_category:category});setBusy(false);if(result.error){setMsg(result.error.message);return;}setSelected(v=>({...v,[field]:value||null}));setMsg('Personalizarea profilului a fost actualizată.');};
 return <div className="hof-profile-editor"><div className="hof-profile-editor-head"><div><b>Personalizare HOF</b><small>Obiectele cumpărate din magazin apar aici.</small></div><span>{owned.length} obiecte</span></div>{labels.map(([category,label,field])=><label key={field}>{label}<select disabled={busy} value={selected[field]||''} onChange={e=>change(category,field,e.target.value)}><option value="">Fără {label.toLowerCase()}</option>{owned.filter(x=>x.category===category).map(x=><option key={x.id} value={x.id}>{x.name} · {x.rarity}</option>)}</select></label>)}{msg&&<small className="hof-editor-message">{msg}</small>}{!owned.length&&<p>Nu ai obiecte cumpărate încă. Intră în HOF Store pentru a-ți construi colecția.</p>}</div>;
}
function HofWalletPill({ session }) {
 const [balance,setBalance]=useState(null);
 useEffect(()=>{let live=true;const load=async()=>{if(!session?.user?.id){setBalance(null);return;}const {data,error}=await supabase.rpc('hof_get_wallet');if(live&&!error)setBalance(Number(data?.[0]?.balance||0));};load();const channel=supabase?.channel('hof-wallet-header-'+session?.user?.id).on('postgres_changes',{event:'*',schema:'public',table:'hof_coin_transactions',filter:'user_id=eq.'+session?.user?.id},load).subscribe();return()=>{live=false;if(channel)supabase.removeChannel(channel);};},[session?.user?.id]);
 if(!session)return null;return <button className="hof-header-wallet" onClick={()=>window.dispatchEvent(new CustomEvent('hof-open-store'))}><Coins size={16}/><strong>{balance===null?'…':balance.toLocaleString('ro-RO')}</strong><span>HC</span></button>;
}

function App() {
  const [session,setSession] = useState(null);
  const [ownBan,setOwnBan] = useState(null);
  const [banCheckComplete,setBanCheckComplete] = useState(false);
  const [profile,setProfile] = useState(null);
  const [people,setPeople] = useState([]);
  const resetQueueSignature = useRef('');
  const [leaderboardProfiles,setLeaderboardProfiles] = useState([]);
  const [periodRanking,setPeriodRanking]=useState('week');
  const [periodProfiles,setPeriodProfiles]=useState([]);
  const [staffActivity,setStaffActivity]=useState([]);
  const [tournaments,setTournaments]=useState([]);
  const [clans,setClans]=useState([]);
  const [clanProfiles,setClanProfiles]=useState([]);
  const [myClan,setMyClan]=useState(null);
  const [clanBusy,setClanBusy]=useState(false);
  const [clanName,setClanName]=useState('');
  const [clanTag,setClanTag]=useState('');
  const [clanDescription,setClanDescription]=useState('');
  const [clanLogoFile,setClanLogoFile]=useState(null);
  const [clanEditLogoFile,setClanEditLogoFile]=useState(null);
  const [clanAdminRows,setClanAdminRows]=useState([]);
  const [clanInvitations,setClanInvitations]=useState([]);
  const [clanInviteQuery,setClanInviteQuery]=useState('');
  const [clanInviteResults,setClanInviteResults]=useState([]);
  const [clanLinkCode,setClanLinkCode]=useState(()=>new URLSearchParams(window.location.search).get('invite')||'');
  const [clanMode,setClanMode]=useState('home');
  const [selectedClanId,setSelectedClanId]=useState(()=>new URLSearchParams(window.location.search).get('clan')||null);

  const [tournamentLoading,setTournamentLoading]=useState(false);
  const [tournamentBusy,setTournamentBusy]=useState(false);
  const [newTournamentType,setNewTournamentType]=useState('⭐ Star Tournament');
  const [newTournamentMinutes,setNewTournamentMinutes]=useState('25');
  const [newTournamentPrize,setNewTournamentPrize]=useState('25');
  const [tournamentClockNow,setTournamentClockNow]=useState(Date.now());
  const [tournamentAnnouncement,setTournamentAnnouncement]=useState(null);
  const tournamentAnnouncementSnapshot=useRef(null);
  const lastTournamentReminderAt=useRef(0);
  const [battlePair,setBattlePair] = useState(null);
  const [battleRequestedPair,setBattleRequestedPair] = useState(null);
  const [battleTargetProfileId,setBattleTargetProfileId] = useState(null);
  const [battleResults,setBattleResults] = useState(null);
  const [battleLoading,setBattleLoading] = useState(false);
  const [battleBusy,setBattleBusy] = useState(false);
  const [battleStatus,setBattleStatus] = useState({is_closed:false,closed_until:null,closed_message:'',active_confrontations:0});
  const [battleLeaderboard,setBattleLeaderboard] = useState([]);
  const [battleClockNow,setBattleClockNow] = useState(Date.now());
  const [battleCloseHours,setBattleCloseHours] = useState('24');
  const [battleCloseMessage,setBattleCloseMessage] = useState('');
  const [votedProfileIds,setVotedProfileIds] = useState([]);
  const [voteHistoryLoaded,setVoteHistoryLoaded] = useState(false);
  const [page,setPage] = useState(()=>new URLSearchParams(window.location.search).get('page')==='tournaments'?'tournaments':'discover');
  const [index,setIndex] = useState(0);
  const [query,setQuery] = useState('');
  const [searchResults,setSearchResults] = useState([]);
  const [searchLoading,setSearchLoading] = useState(false);
  const [authOpen,setAuthOpen] = useState(false);
  const [authMode,setAuthMode] = useState('signup');
  const [pendingVerificationEmail,setPendingVerificationEmail] = useState(()=>window.localStorage.getItem('hof_pending_verification_email')||'');
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [mobileMenu,setMobileMenu] = useState(false);
  const [editing,setEditing] = useState(false);
  const [publicProfile,setPublicProfile] = useState(null);
  const [profileAwards,setProfileAwards] = useState([]);
  const [awardBusy,setAwardBusy] = useState(false);
  const [surveyChoiceOpen,setSurveyChoiceOpen] = useState(false);
  const [surveyChoiceBusy,setSurveyChoiceBusy] = useState(false);
  const [qrProfile,setQrProfile] = useState(null);
  const [forcedSurveyProfile,setForcedSurveyProfile] = useState(null);
  const [admin,setAdmin] = useState(false);
  const [owner,setOwner] = useState(false);
  const [cofounder,setCofounder] = useState(false);
  const [adminTab,setAdminTab] = useState('overview');
  const [adminCoinUser,setAdminCoinUser] = useState('');
  const [adminCoinSearch,setAdminCoinSearch] = useState('');
  const [adminCoinAmount,setAdminCoinAmount] = useState('100');
  const [adminCoinReason,setAdminCoinReason] = useState('');
  const [adminCoinBusy,setAdminCoinBusy] = useState(false);
  const [adminProfiles,setAdminProfiles] = useState([]);
  const [passwordResetBusyId,setPasswordResetBusyId] = useState(null);
  const [manualVoteInputs,setManualVoteInputs] = useState({});
  const [reports,setReports] = useState([]);
  const [banIds,setBanIds] = useState([]);
  const [banEmails,setBanEmails] = useState({});
  const [uniqueVisitorCount,setUniqueVisitorCount] = useState(null);
  const [profileLoading,setProfileLoading] = useState(false);
  const [clockNow,setClockNow] = useState(Date.now());
  const configured = !!supabase;

  const notify = msg => { setNotice(msg); window.clearTimeout(window.__hofTimer); window.__hofTimer = window.setTimeout(()=>setNotice(''),4000); };
  useEffect(()=>{const open=()=>go('store');window.addEventListener('hof-open-store',open);return()=>window.removeEventListener('hof-open-store',open);},[]);
  const go = p => { if(p!=='discover')setForcedSurveyProfile(null); setPage(p); setMobileMenu(false); if (window.location.pathname !== '/') window.history.pushState({},'','/'); window.scrollTo(0,0); };
  const copyBattleLink = async () => {
    if (battlePair?.length !== 2) { notify('Nu există o confruntare activă de copiat.'); return; }
    const url = `${location.origin}/battles?one=${encodeURIComponent(battlePair[0].id)}&two=${encodeURIComponent(battlePair[1].id)}`;
    try { await navigator.clipboard.writeText(url); notify('Linkul Battle a fost copiat.'); }
    catch { notify('Nu am putut copia linkul Battle.'); }
  };
  const openBattleForProfile = person => { setPublicProfile(null); go('tournaments'); };
  const withClanTags = async rows => {
    if (!supabase || !rows?.length) return rows || [];
    const ids=rows.map(p=>p.id).filter(Boolean);
    if (!ids.length) return rows;
    const {data}=await supabase.from('clan_members').select('user_id,clans(tag)').in('user_id',ids);
    const tags=new Map((data||[]).map(x=>[x.user_id,x.clans?.tag]));
    return rows.map(p=>({...p,clan_tag:tags.get(p.id)||null}));
  };
  const withProfileControls = async rows => {
    if (!supabase || !rows?.length) return rows || [];
    const ids = rows.map(person => person.id).filter(Boolean);
    if (!ids.length) return rows;
    const { data, error } = await supabase.rpc('get_profile_controls', { p_user_ids: ids });
    if (error || !data) return rows;
    const controls = new Map(data.map(person => [person.id, person]));
    return withClanTags(rows.map(person => controls.has(person.id)
      ? { ...person, ...controls.get(person.id) }
      : person));
  };
  const withLeaderboardPositions = async rows => {
    if (!supabase || !rows?.length) return rows || [];
    const ids = rows.map(person => person.id).filter(Boolean);
    if (!ids.length) return rows;
    const { data, error } = await supabase.rpc('get_profile_positions', { p_user_ids: ids });
    if (error || !data) return rows;
    const positions = new Map(data.map(item => [item.user_id, Number(item.leaderboard_position)]));
    return rows.map(person => ({ ...person, leaderboard_position: positions.get(person.id) ?? null }));
  };
  const getRecentlyResetProfiles = async () => {
    if (!supabase) return { profiles: [], signature: '' };
    const { data: resetRows, error } = await supabase.rpc('get_recently_reset_profile_ids');
    if (error || !resetRows?.length) return { profiles: [], signature: '' };
    const ids=resetRows.map(row=>row.profile_id);
    const { data, error: profileError } = await supabase.from('profiles').select('*').in('id',ids).eq('profile_complete',true);
    if (profileError || !data) return { profiles: [], signature: '' };
    const byId=new Map(data.map(person=>[person.id,person]));
    const profiles=resetRows.map(row=>byId.get(row.profile_id)).filter(person=>person?.survey_opt_in===true);
    const signature=resetRows.map(row=>`${row.profile_id}:${row.reset_at}`).join('|');
    return { profiles: await withLeaderboardPositions(await withProfileControls(profiles)), signature };
  };
  const shuffleProfiles = rows => {
    const shuffled=[...rows];
    for (let i=shuffled.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1));
      [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
    }
    return shuffled;
  };
  const loadPeople = async () => {
    if (!supabase) return;
    const {data,error} = await supabase.rpc('discover_profiles',{result_limit:10000});
    if (!error && data) {
      const { profiles: resetProfiles, signature } = await getRecentlyResetProfiles();
      resetQueueSignature.current=signature;
      const resetIds=new Set(resetProfiles.map(person=>person.id));
      const randomized=shuffleProfiles(data.filter(person=>!resetIds.has(person.id)));
      const enriched = await withLeaderboardPositions(await withProfileControls([...resetProfiles,...randomized]));
      setPeople(enriched.filter(person => !person.is_banned));
    }
  };
  useEffect(()=>{
    if (page !== 'search' || !supabase) return;
    const term=query.trim().replace(/^@/,'');
    if (!term) { setSearchResults([]); setSearchLoading(false); return; }
    let live=true;
    setSearchLoading(true);
    const timer=window.setTimeout(async()=>{
      const pattern=`%${term}%`;
      const { data, error } = await supabase.from('profiles')
        .select('*')
        .eq('profile_complete',true)
        .or(`display_name.ilike.${pattern},username.ilike.${pattern},city.ilike.${pattern}`)
        .order('display_name',{ascending:true})
        .limit(1000);
      if (!live) return;
      if (error) {
        setSearchResults([]);
        notify(error.message);
      } else {
        const found=(data||[]).sort((a,b)=>a.display_name.localeCompare(b.display_name));
        const enriched = await withLeaderboardPositions(await withProfileControls(found));
        setSearchResults(enriched.filter(person => !person.is_banned));
      }
      if (live) setSearchLoading(false);
    },250);
    return ()=>{live=false;window.clearTimeout(timer);};
  },[page,query]);
  const loadNextBattle = async () => {
    if (!supabase) { setBattlePair(null); setBattleLoading(false); return; }
    setBattleLoading(true);
    setBattleResults(null);
    const { data: statusRows, error: statusError } = await supabase.rpc('get_battle_status');
    if (statusError) {
      setBattlePair(null);
      setBattleLoading(false);
      notify(statusError.message);
      return;
    }
    const status = statusRows?.[0] || {is_closed:false,closed_until:null,closed_message:'',active_confrontations:0,phase:'voting',phase_ends_at:null,cycle_id:1};
    setBattleStatus(status);
    if (status.phase === 'results') {
      const { data: results, error: resultsError } = await supabase.rpc('get_battle_leaderboard');
      setBattleLeaderboard(resultsError ? [] : results || []);
      setBattleRequestedPair(null);
      setBattleTargetProfileId(null);
      setBattlePair(null);
      setBattleLoading(false);
      if (resultsError) notify(resultsError.message);
      return;
    }
    setBattleLeaderboard([]);
    if (status.is_closed) {
      setBattlePair(null);
      setBattleLoading(false);
      return;
    }
    if (!session?.user?.id) {
      setBattlePair(null);
      setBattleLoading(false);
      return;
    }
    let matchupRequest;
    if (battleRequestedPair?.length === 2) {
      matchupRequest = supabase.rpc('get_battle_pair', {p_profile_one:battleRequestedPair[0],p_profile_two:battleRequestedPair[1]});
    } else if (battleTargetProfileId) {
      matchupRequest = supabase.rpc('get_battle_for_profile', {p_profile_id:battleTargetProfileId});
    } else {
      matchupRequest = supabase.rpc('get_next_battle');
    }
    const { data: matchup, error: matchupError } = await matchupRequest;
    if (matchupError) {
      setBattlePair(null);
      setBattleLoading(false);
      notify(matchupError.message);
      return;
    }
    const match = matchup?.[0];
    if (!match) {
      setBattlePair(null);
      setBattleLoading(false);
      if (battleRequestedPair || battleTargetProfileId) notify('Nu mai este disponibilă această confruntare.');
      setBattleRequestedPair(null);
      setBattleTargetProfileId(null);
      window.history.replaceState({page:'battles'},'', '/battles');
      return;
    }
    const { data, error } = await supabase.from('profiles').select('*').in('id',[match.profile_one,match.profile_two]);
    if (error || !data) {
      setBattlePair(null);
      setBattleLoading(false);
      if (error) notify(error.message);
      return;
    }
    const enriched = await withProfileControls(data);
    const byId = new Map(enriched.map(person=>[person.id,person]));
    setBattlePair([byId.get(match.profile_one),byId.get(match.profile_two)].filter(person=>person && !person.is_banned));
    if (battleRequestedPair || battleTargetProfileId) window.history.replaceState({page:'battles'},'', '/battles');
    setBattleRequestedPair(null);
    setBattleTargetProfileId(null);
    setBattleLoading(false);
  };
  const loadPeriodRanking=async(period='week')=>{const {data,error}=await supabase.rpc('hof_weekly_monthly_leaderboard',{p_period:period,p_limit:50});if(error){notify(error.message);return;}const enriched=await withProfileControls((data||[]).map(person=>({...person,id:person.user_id})));setPeriodProfiles(enriched);};
  const loadLeaderboard = async () => {
    if (!supabase) return;
    const { data, error } = await supabase.rpc('get_leaderboard_top10');
    if (!error && data) {
      const enriched = await withLeaderboardPositions(await withProfileControls(data));
      setLeaderboardProfiles(enriched.filter(person => !person.is_banned));
    }
    else if (error) setLeaderboardProfiles(people.filter(person=>!person.discover_hidden_until || new Date(person.discover_hidden_until).getTime()<=Date.now()).sort((a,b)=>(b.known_count||0)-(a.known_count||0)).slice(0,10));
  };
  const loadClans=async()=>{
    if(!supabase)return;
    const {data,error}=await supabase.from('clans').select('id,name,tag,description,logo_url,leader_id,is_private,invite_code,created_at,clan_members(user_id,role)').order('created_at',{ascending:false});
    if(error){notify(error.message);return;}
    const {data:voteRows,error:voteError}=await supabase.rpc('hof_clan_leaderboard');
    if(voteError){notify(voteError.message);return;}
    const voteTotals=new Map((voteRows||[]).map(row=>[row.id,Number(row.total_votes||0)]));
    const rows=(data||[]).map(c=>({...c,member_count:c.clan_members?.length||0,total_votes:voteTotals.get(c.id)||0}));
    const memberIds=[...new Set(rows.flatMap(c=>[c.leader_id,...(c.clan_members||[]).map(m=>m.user_id)]).filter(Boolean))];
    if(memberIds.length){const {data:memberProfiles}=await supabase.from('profiles').select('id,display_name,username,avatar_url').in('id',memberIds);setClanProfiles(memberProfiles||[]);}
    else setClanProfiles([]);
    setClans(rows);setMyClan(rows.find(c=>c.clan_members?.some(m=>m.user_id===session?.user?.id))||null);
  };
  const loadClanAdmin=async()=>{const {data,error}=await supabase.rpc('hof_clan_admin_list');if(error)notify(error.message);else setClanAdminRows(data||[]);};
  const loadClanInvitations=async()=>{if(!supabase||!session?.user?.id)return;const {data,error}=await supabase.rpc('hof_clan_my_invitations');if(error)notify(error.message);else setClanInvitations(data||[]);};
  const searchClanInvitees=value=>{setClanInviteQuery(value);const term=value.trim().replace(/^@/,'').toLowerCase();setClanInviteResults(term.length<2?[]:people.filter(p=>p.id!==session?.user?.id&&p.profile_complete!==false&&((p.username||'').toLowerCase().includes(term)||(p.display_name||'').toLowerCase().includes(term))).slice(0,8));};
  const sendClanInvite=async userId=>{setClanBusy(true);const {error}=await supabase.rpc('hof_clan_invite',{p_invitee_id:userId});setClanBusy(false);if(error){notify(error.message);return;}setClanInviteQuery('');setClanInviteResults([]);notify('Invitația a fost trimisă!');};
  const respondClanInvite=async(id,accept)=>{setClanBusy(true);const {error}=await supabase.rpc('hof_clan_respond_invitation',{p_invitation_id:id,p_accept:accept});setClanBusy(false);if(error){notify(error.message);return;}await loadClanInvitations();await loadClans();notify(accept?'Ai acceptat invitația și ai intrat în clan!':'Ai refuzat invitația.');};
  const setClanPrivacy=async value=>{setClanBusy(true);const {error}=await supabase.rpc('hof_clan_set_privacy',{p_is_private:value});setClanBusy(false);if(error){notify(error.message);return;}await loadClans();notify(value?'Clanul este acum privat.':'Clanul este acum public.');};
  const kickClanMember=async userId=>{const member=people.find(p=>p.id===userId);if(!confirm('Sigur vrei să elimini '+(member?.display_name||'acest membru')+' din clan?'))return;setClanBusy(true);const {error}=await supabase.rpc('hof_clan_kick',{p_user_id:userId});setClanBusy(false);if(error){notify(error.message);return;}await loadClans();notify('Membrul a fost eliminat din clan.');};
  const createClan=async e=>{
    e.preventDefault();if(!session)return;setClanBusy(true);
    let logoUrl=null;
    if(clanLogoFile){
      const ext=(clanLogoFile.name.split('.').pop()||'png').toLowerCase();
      const path=session.user.id+'/clan-logos/'+crypto.randomUUID()+'.'+ext;
      const upload=await supabase.storage.from('avatars').upload(path,clanLogoFile,{upsert:true,contentType:clanLogoFile.type});
      if(upload.error){setClanBusy(false);notify('Nu am putut încărca logo-ul: '+upload.error.message);return;}
      logoUrl=supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    }
    const {error}=await supabase.rpc('hof_clan_create',{p_name:clanName.trim(),p_tag:clanTag.trim().toUpperCase(),p_description:clanDescription.trim(),p_logo_url:logoUrl});
    setClanBusy(false);
    if(error){
      const message=error.code==='PGRST202'||error.message?.includes('schema cache')
        ?'Funcția de creare clan nu există încă în baza de date conectată. Migrarea SQL trebuie aplicată în baza de PREVIEW.'
        :error.message;
      notify(message);return;
    }
    setClanName('');setClanTag('');setClanDescription('');setClanLogoFile(null);
    e.currentTarget.reset();await loadClans();notify('Clan creat cu succes!');
  };
  const joinClan=async id=>{setClanBusy(true);const {error}=await supabase.rpc('hof_clan_join',{p_clan_id:id});setClanBusy(false);if(error){notify(error.message);return;}await loadClans();notify('Te-ai alăturat clanului!');};
  const shareClan=async clan=>{const url=location.origin+'/?page=clans&clan='+encodeURIComponent(clan.id)+'&invite='+encodeURIComponent(clan.invite_code);try{await navigator.clipboard.writeText(url);notify('Linkul clanului a fost copiat!');}catch{notify('Nu am putut copia linkul.');}};
  const joinClanByLink=async code=>{setClanBusy(true);const {error}=await supabase.rpc('hof_clan_join_by_link',{p_invite_code:code});setClanBusy(false);if(error){notify(error.message);return;}await loadClans();notify('Te-ai alăturat clanului prin link!');};
  const leaveClan=async()=>{if(!confirm('Sigur vrei să părăsești clanul?'))return;setClanBusy(true);const {error}=await supabase.rpc('hof_clan_leave');setClanBusy(false);if(error){notify(error.message);return;}await loadClans();notify('Ai părăsit clanul.');};
  const updateClanDetails=async()=>{
    if(!myClan)return;
    const name=prompt('Noul nume al clanului (3-24 caractere):',myClan.name);if(name===null)return;
    const tag=prompt('Noul tag (3 caractere):',myClan.tag);if(tag===null)return;
    const description=prompt('Noua descriere (maxim 500 caractere):',myClan.description||'');if(description===null)return;
    setClanBusy(true);let logoUrl=myClan.logo_url||null;
    if(clanEditLogoFile){const ext=(clanEditLogoFile.name.split('.').pop()||'png').toLowerCase();const path=session.user.id+'/clan-logos/'+crypto.randomUUID()+'.'+ext;const upload=await supabase.storage.from('avatars').upload(path,clanEditLogoFile,{upsert:true,contentType:clanEditLogoFile.type});if(upload.error){setClanBusy(false);notify('Nu am putut încărca poza: '+upload.error.message);return;}logoUrl=supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;}
    const {error}=await supabase.rpc('hof_clan_update_details',{p_name:name.trim(),p_tag:tag.trim().toUpperCase(),p_description:description.trim(),p_logo_url:logoUrl});
    setClanBusy(false);if(error){notify(error.message);return;}setClanEditLogoFile(null);await loadClans();notify('Detaliile clanului au fost actualizate.');
  };
  const deleteOwnClan=async()=>{if(!confirm('Ești sigur? Clanul și membrii săi vor fi eliminați definitiv.'))return;if(!confirm('Confirmă încă o dată ștergerea definitivă a clanului.'))return;setClanBusy(true);const {error}=await supabase.rpc('hof_clan_delete_own');setClanBusy(false);if(error){notify(error.message);return;}setSelectedClanId(null);await loadClans();notify('Clanul tău a fost șters.');};
  const renameClan=async()=>{const name=prompt('Noul nume al clanului:',myClan?.name||'');if(!name)return;setClanBusy(true);const {error}=await supabase.rpc('hof_clan_rename',{p_name:name});setClanBusy(false);if(error){notify(error.message);return;}await loadClans();notify('Numele clanului a fost schimbat.');};
  const deleteClan=async id=>{if(!confirm('Ștergi definitiv acest clan?'))return;const {error}=await supabase.rpc('hof_clan_admin_delete',{p_clan_id:id});if(error){notify(error.message);return;}await loadClanAdmin();await loadClans();notify('Clan șters.');};
  const loadAdmin = async () => {
    if (!supabase) return;
    const [p,r,b,v,battle] = await Promise.all([
      supabase.rpc('admin_list_profiles'),
      supabase.rpc('admin_list_reports'),
      supabase.rpc('admin_list_bans'),
      supabase.rpc('admin_get_unique_visitor_count'),
      supabase.rpc('get_battle_status')
    ]);
    if (p.error || r.error || b.error) { notify((p.error || r.error || b.error).message); return; }
    setUniqueVisitorCount(v.error ? null : Number(v.data || 0));
    if (!battle.error && battle.data?.[0]) setBattleStatus(battle.data[0]);
    setAdminProfiles(await withProfileControls(p.data || [])); setReports(r.data || []); setBanIds((b.data || []).map(x=>x.user_id));
    setBanEmails(Object.fromEntries((b.data || []).filter(x=>x.email).map(x=>[x.user_id,x.email])));
    if(owner||cofounder){const {data:log}=await supabase.from('hof_staff_activity').select('*').order('created_at',{ascending:false}).limit(100);setStaffActivity(log||[]);}
  };

  useEffect(()=>{
    if (!supabase) return;
    supabase.auth.getSession().then(({data})=>setSession(data.session));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((event,s)=>{
      setSession(s);
      if(event==='PASSWORD_RECOVERY'){
        setAuthMode('reset');
        setAuthOpen(true);
      }
    });
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    if (!session?.user?.id) {
      setOwnBan(null);
      setBanCheckComplete(true);
      return;
    }
    let live=true;
    setBanCheckComplete(false);
    (async()=>{
      const {data,error}=await supabase.rpc('get_my_ban_status');
      if(!live)return;
      setOwnBan(!error&&data?.length?data[0]:null);
      setBanCheckComplete(true);
    })();
    return ()=>{live=false;};
  },[session?.user?.id]);
  useEffect(()=>{
    if (!supabase || !session?.user) { setProfile(null); setAdmin(false); setOwner(false); setCofounder(false); return; }
    let live=true;
    (async()=>{
const [pr, ownerCheck, cofounderCheck, staffCheck] = await Promise.all([
  supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
  supabase.rpc('is_admin'),
  supabase.rpc('is_cofounder'),
  supabase.rpc('is_staff')
]);

if (!live) return;
if (!pr.error && pr.data) { const [loadedProfile]=(await withLeaderboardPositions(await withProfileControls([pr.data]))); setProfile(loadedProfile); if(loadedProfile?.profile_complete && loadedProfile.survey_opt_in===null) setSurveyChoiceOpen(true); }
const isOwner = !ownerCheck.error && ownerCheck.data === true;
const isCofounder = !cofounderCheck.error && cofounderCheck.data === true;
const isStaff = !staffCheck.error && staffCheck.data === true;
setOwner(isOwner);
setCofounder(isCofounder);
setAdmin(isOwner || isStaff);
    })();
    return ()=>{live=false;};
  },[session]);
  useEffect(()=>{
    const targetId=page==='profile'?profile?.id:page==='public-profile'?publicProfile?.id:null;
    if(!targetId||!supabase){setProfileAwards([]);return;}
    let live=true;
    (async()=>{const {data,error}=await supabase.from('hof_tournament_awards').select('id,profile_id,badge_name,awarded_at').eq('profile_id',targetId).order('awarded_at',{ascending:false});if(live)setProfileAwards(error?[]:(data||[]));})();
    return ()=>{live=false;};
  },[page,profile?.id,publicProfile?.id]);
  const selectTournamentAward=async awardId=>{
    if(!session?.user?.id||!profile||awardBusy)return;
    setAwardBusy(true);
    const {error}=await supabase.rpc('hof_select_tournament_award',{p_award_id:awardId||null});
    setAwardBusy(false);
    if(error){notify(error.message);return;}
    setProfile(current=>current?{...current,selected_tournament_award_id:awardId||null}:current);
    notify(awardId?'Insigna a fost selectată în profil.':'Insigna afișată a fost retrasă.');
  };
  useEffect(()=>{
    if(!session?.user?.id||page!=='profile')return;
    let live=true;
    const refreshOwnProfile=async()=>{
      const {data,error}=await supabase.from('profiles').select('*').eq('id',session.user.id).maybeSingle();
      if(!live||error||!data)return;
      const [updated]=await withLeaderboardPositions(await withProfileControls([data]));
      if(live)setProfile(updated);
    };
    refreshOwnProfile();
    const timer=window.setInterval(refreshOwnProfile,15000);
    return ()=>{live=false;window.clearInterval(timer);};
  },[session?.user?.id,page]);
  useEffect(()=>{
    let live=true;
    if (!session?.user) {
      setVotedProfileIds([]);
      setVoteHistoryLoaded(true);
      setIndex(0);
      return;
    }
    setVoteHistoryLoaded(false);
    setIndex(0);
    (async()=>{
      const {data,error}=await supabase.rpc('get_voted_profile_ids');
      if(!live)return;
      if(error){setVotedProfileIds([]);notify(error.message);}
      else setVotedProfileIds((data||[]).map(row=>row.target_profile));
      setVoteHistoryLoaded(true);
    })();
    return ()=>{live=false;};
  },[session?.user?.id]);
  useEffect(()=>{
    if (!session?.user?.id || page !== 'discover') return;
    let live = true;
    const refreshVoteHistory = async () => {
      const [{ data, error }, resetQueue] = await Promise.all([
        supabase.rpc('get_voted_profile_ids'),
        getRecentlyResetProfiles()
      ]);
      if (!live) return;
      if (!error) setVotedProfileIds(current => [...new Set([...current, ...(data || []).map(row => row.target_profile)])]);
      if (resetQueue.signature && resetQueue.signature !== resetQueueSignature.current) {
        resetQueueSignature.current=resetQueue.signature;
        const resetIds=new Set(resetQueue.profiles.map(person=>person.id));
        setPeople(current=>[
          ...resetQueue.profiles,
          ...current.filter(person=>!resetIds.has(person.id))
        ]);
        setIndex(0);
      }
    };
    refreshVoteHistory();
    const timer = window.setInterval(refreshVoteHistory, 15000);
    window.addEventListener('focus', refreshVoteHistory);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshVoteHistory);
    };
  },[session?.user?.id,page]);
  useEffect(()=>{
    if (session?.user?.email_confirmed_at || session?.user?.confirmed_at) {
      window.localStorage.removeItem('hof_pending_verification_email');
      setPendingVerificationEmail('');
    }
  },[session]);
  useEffect(()=>{loadPeople();loadTournaments();},[]);
  useEffect(()=>{
    if(page==='battles') loadNextBattle();
    else { setBattlePair(null); setBattleResults(null); }
  },[page,session?.user?.id]);
  // Refresh battle status periodically. get_battle_status() also creates
  // matchups for newly eligible profiles during the current voting cycle.
  useEffect(()=>{
    if (page !== 'battles' || !supabase) return;
    let live = true;
    const refreshBattleStatus = async () => {
      const { data, error } = await supabase.rpc('get_battle_status');
      if (!live || error || !data?.[0]) return;
      setBattleStatus(data[0]);
      if (!battlePair?.length && !battleLoading && session?.user?.id) {
        await loadNextBattle();
      }
    };
    const timer = window.setInterval(refreshBattleStatus, 15000);
    return () => { live = false; window.clearInterval(timer); };
  },[page,session?.user?.id,battlePair?.length,battleLoading]);
  useEffect(()=>{
    if (!supabase) return;
    try {
      const key='hof_visitor_id';
      let visitorId=window.localStorage.getItem(key);
      if(!visitorId){visitorId=window.crypto.randomUUID();window.localStorage.setItem(key,visitorId);}
      supabase.rpc('track_site_visitor',{p_visitor_id:visitorId}).then(()=>undefined).catch(()=>undefined);
    } catch { /* Visitor counting is optional when browser storage is unavailable. */ }
  },[]);
  useEffect(()=>{if(page==='clans'){loadClans();loadClanInvitations();}if(page==='clan-admin'&&(owner||cofounder))loadClanAdmin();},[page,session?.user?.id,owner,cofounder]);
  useEffect(()=>{ if(page==='admin' && admin) loadAdmin(); if(page==='ranking'){loadLeaderboard();loadPeriodRanking('week');} if(page==='tournaments')loadTournaments(); },[page,admin,session?.user?.id]);
  useEffect(()=>{
    if(!supabase)return;
    let live=true;
    let checking=false;
    const checkTournamentUpdates=async()=>{
      if(checking || document.visibilityState==='hidden')return;
      checking=true;
      try{
        const {data,error}=await supabase.rpc('hof_tournament_state');
        if(!live || error || !Array.isArray(data))return;
        const current=data.find(t=>['registration','active','results'].includes(t.status))||data[0]||null;
        if(!current){tournamentAnnouncementSnapshot.current=null;return;}
        const previous=tournamentAnnouncementSnapshot.current;
        const snapshot={id:current.id,status:current.status,round:Number(current.current_round||0)};
        tournamentAnnouncementSnapshot.current=snapshot;

        // During registration, keep inviting people who have not joined yet.
        // Reminders rotate every 60 seconds and stop as soon as the user joins.
        if(snapshot.status==='registration'){
          if(current.my_registered){
            setTournamentAnnouncement(existing=>existing?.kind==='registration'?null:existing);
            return;
          }
          if(Date.now()-lastTournamentReminderAt.current>=60000){
            const reminders=[
              'Locurile sunt limitate la 32 de participanți. Rezervă-ți locul și intră în competiție!',
              'Nu rămâne doar spectator! Înscrie-te acum și luptă pentru insigna turneului.',
              'Înscrierile sunt deschise. Durează doar un moment să-ți rezervi locul!'
            ];
            const reminderIndex=Math.floor(Date.now()/60000)%reminders.length;
            setTournamentAnnouncement({title:'ȚI-AI REZERVAT LOCUL ÎN TURNEU?',message:reminders[reminderIndex],kind:'registration',id:snapshot.id,stamp:Date.now()});
            lastTournamentReminderAt.current=Date.now();
          }
          return;
        }

        if(!previous)return;
        let announcement=null;
        if(previous.id!==snapshot.id){
          announcement={title:'UN NOU TURNEU HALL OF FAME',message:'Preînscrierile sunt deschise! Intră să vezi turneul și să te înscrii.',kind:'registration'};
        }else if(previous.status!==snapshot.status){
          if(snapshot.status==='active')announcement={title:'A ÎNCEPUT TURNEUL!',message:'Confruntările sunt live. Intră și votează favoriții!',kind:'active'};
          if(snapshot.status==='results')announcement={title:'TURNEU ÎNCHEIAT',message:'Rezultatele turneului sunt disponibile. Vezi cine a câștigat!',kind:'results'};
        }else if(snapshot.status==='active' && snapshot.round>previous.round){
          announcement={title:'A ÎNCEPUT O NOUĂ RUNDĂ',message:'Runda '+snapshot.round+' este acum activă. Intră să votezi confruntările!',kind:'active'};
        }
        if(announcement)setTournamentAnnouncement({...announcement,id:snapshot.id,stamp:Date.now()});
      }catch{/* Notifications must never interrupt voting. */}
      finally{checking=false;}
    };
    checkTournamentUpdates();
    const timer=window.setInterval(checkTournamentUpdates,20000);
    const onVisible=()=>{if(document.visibilityState==='visible')checkTournamentUpdates();};
    document.addEventListener('visibilitychange',onVisible);
    return()=>{live=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
  },[]);
  useEffect(()=>{
    if(page!=='tournaments')return;
    let live=true;
    let refreshing=false;
    setTournamentClockNow(Date.now());
    const clockTimer=window.setInterval(()=>setTournamentClockNow(Date.now()),1000);
    const refreshTournaments=async()=>{
      if(refreshing)return;
      refreshing=true;
      try { await loadTournaments(); }
      finally { refreshing=false; }
    };
    const refreshTimer=window.setInterval(()=>{
      if(live)refreshTournaments();
    },10000);
    return()=>{
      live=false;
      window.clearInterval(clockTimer);
      window.clearInterval(refreshTimer);
    };
  },[page,session?.user?.id]);
  useEffect(()=>{
    if(page!=='battles') return;
    const timer=setInterval(()=>setBattleClockNow(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[page]);
  useEffect(()=>{
    if(page!=='battles') return;
    const deadlines=[battleStatus.phase_ends_at,battleStatus.is_closed?battleStatus.closed_until:null].filter(Boolean).map(Date.parse).filter(Number.isFinite);
    if(!deadlines.length) return;
    const delay=Math.max(0,Math.min(...deadlines)-Date.now()+250);
    const timer=setTimeout(()=>loadNextBattle(),delay);
    return ()=>clearTimeout(timer);
  },[page,battleStatus.phase_ends_at,battleStatus.is_closed,battleStatus.closed_until]);
  useEffect(()=>{
    const timer = window.setInterval(()=>setClockNow(Date.now()),30000);
    return ()=>window.clearInterval(timer);
  },[]);

  const openPublicProfile = async username => {
    if (!supabase) return;
    setProfileLoading(true);
    const clean = String(username).replace(/^@/,'').toLowerCase();
    const {data,error} = await supabase.from('profiles').select('*').eq('username',clean).eq('profile_complete',true).maybeSingle();
    setProfileLoading(false);
    if(error || !data){notify('Profilul nu a fost găsit.');return;}
    const [enriched] = await withLeaderboardPositions(await withProfileControls([data]));
    if (enriched?.is_banned) { notify('Acest profil nu este disponibil.'); return; }
    setPublicProfile(enriched); setPage('public-profile');
    window.history.pushState({page:'public-profile'},'',`/profile/${encodeURIComponent(clean)}`);
    window.scrollTo(0,0);
  };
  useEffect(()=>{
    const route = () => {
      const m = location.pathname.match(/^\/profile\/([^/]+)/);
      if(m) openPublicProfile(decodeURIComponent(m[1]));
      else if(location.pathname==='/battles'){
        const params=new URLSearchParams(location.search);
        const one=params.get('one'),two=params.get('two');
        setBattleRequestedPair(one&&two?[one,two]:null);
        setBattleTargetProfileId(params.get('profile'));
        setPublicProfile(null);setPage('battles');
      }
      else if(location.pathname==='/'){const params=new URLSearchParams(location.search);setPublicProfile(null);setPage(['tournaments','clans','clan-admin'].includes(params.get('page'))?params.get('page'):'discover');}
    };
    route(); window.addEventListener('popstate',route); return ()=>window.removeEventListener('popstate',route);
  },[]);
  const votingPeople = useMemo(()=>people.filter(person=>!person.is_banned && (!session?.user?.id || person.id!==session.user.id) && (!session || !votedProfileIds.includes(person.id)) && (!person.discover_hidden_until || new Date(person.discover_hidden_until).getTime()<=clockNow)),[people,clockNow,session?.user?.id,votedProfileIds]);
  const current = forcedSurveyProfile || (voteHistoryLoaded && votingPeople.length ? votingPeople[index % votingPeople.length] : null);
  const needsProfile = session && (!profile?.profile_complete || editing);
  const imageOf = p => p?.avatar_url || p?.avatar;
  const hiddenDaysRemaining = profile?.discover_hidden_until
    ? Math.max(0, Math.ceil((new Date(profile.discover_hidden_until).getTime() - clockNow) / 86400000))
    : 0;
  const canManageStaff = owner || cofounder;
  const canManageTournaments = admin || owner || cofounder;
  const battleTotal = Number(battleResults?.one||0) + Number(battleResults?.two||0);
  const cannotVoteOwnBattle = !!session?.user?.id && !!battlePair?.some(person=>person.id===session.user.id);
  const adminSections = owner || cofounder
    ? [['overview','Prezentare'],['coins','HOF Coins'],['tournaments','Turnee'],['users','Utilizatori'],['reports','Rapoarte'],['staff','Staff'],['activity','Jurnal staff']]
    : [['overview','Prezentare'],['tournaments','Turnee'],['users','Utilizatori'],['reports','Rapoarte']];

  async function grantAdminHofCoins() {
    const amount = Number(adminCoinAmount);
    if (!owner) { notify('Doar Founder poate acorda HOF Coins.'); return; }
    if (!adminCoinUser) { notify('Selectează utilizatorul.'); return; }
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000) { notify('Suma trebuie să fie între 1 și 1.000.000 HC.'); return; }
    if (!adminCoinReason.trim()) { notify('Motivul este obligatoriu.'); return; }
    setAdminCoinBusy(true);
    const { data, error } = await supabase.rpc('admin_grant_hof_coins', { p_user_id: adminCoinUser, p_amount: amount, p_reason: adminCoinReason.trim() });
    setAdminCoinBusy(false);
    if (error) { notify(error.message || 'Nu s-au putut acorda HOF Coins.'); return; }
    notify('HOF Coins acordați. Sold nou: ' + Number(data || 0).toLocaleString('ro-RO') + ' HC.');
    setAdminCoinReason('');
    setAdminCoinAmount('100');
    await loadAdmin();
  }

  async function authSubmit(e) {
    e.preventDefault(); if(!supabase)return; setBusy(true);
    const f=new FormData(e.currentTarget);
    if(authMode==='forgot'){
      setBusy(false);
      return;
    }
    if(authMode==='reset'){
      const password=String(f.get('password')||'');
      const confirmation=String(f.get('password_confirmation')||'');
      if(password!==confirmation){setBusy(false);notify('Parolele nu se potrivesc.');return;}
      const {error}=await supabase.auth.updateUser({password});
      setBusy(false);
      if(error)notify(error.message);
      else {setAuthOpen(false);setAuthMode('login');notify('Parola a fost schimbată.');}
      return;
    }
    const result=authMode==='signup'
      ? await supabase.auth.signUp({email:f.get('email'),password:f.get('password')})
      : await supabase.auth.signInWithPassword({email:f.get('email'),password:f.get('password')});
    setBusy(false);
    if(result.error) notify(result.error.message);
    else if(authMode==='signup' && !result.data?.user?.email_confirmed_at && !result.data?.user?.confirmed_at) {
      const email=String(f.get('email')).trim();
      window.localStorage.setItem('hof_pending_verification_email',email);
      setPendingVerificationEmail(email);
      setAuthOpen(false);
    } else {setAuthOpen(false);notify(authMode==='signup'?'Cont creat!':'Te-ai conectat.');}
  }
  async function setSurveyOptIn(enabled){if(!session?.user?.id||surveyChoiceBusy)return;setSurveyChoiceBusy(true);const {error}=await supabase.rpc('hof_set_survey_opt_in',{p_enabled:enabled});setSurveyChoiceBusy(false);if(error){notify(error.message);return;}setProfile(current=>current?{...current,survey_opt_in:enabled}:current);setSurveyChoiceOpen(false);await loadPeople();notify(enabled?'Sondajul tău este activ.':'Ai ales să nu participi la sondaje.');}
  async function saveProfile(e) {
    e.preventDefault(); if(!session)return; setBusy(true);
    const f=new FormData(e.currentTarget); let avatar=profile?.avatar_url||null; const file=f.get('avatar');
    if(file?.size){const ext=file.name.split('.').pop();const path=`${session.user.id}/${crypto.randomUUID()}.${ext}`;
      const up=await supabase.storage.from('avatars').upload(path,file,{upsert:true});
      if(up.error){setBusy(false);notify(up.error.message);return;}
      avatar=supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    }
    const {data,error}=await supabase.from('profiles').update({
      display_name:f.get('display_name').trim(),username:f.get('username').trim().toLowerCase(),
      city:f.get('city').trim(),avatar_url:avatar,profile_theme:f.get('profile_theme')||'midnight',profile_accent:f.get('profile_accent')||'violet',profile_complete:true
    }).eq('id',session.user.id).select().single();
    setBusy(false); if(error)notify(error.message); else {setProfile((await withLeaderboardPositions(await withProfileControls([data])))[0]);if(data.profile_complete&&data.survey_opt_in===null)setSurveyChoiceOpen(true);setEditing(false);notify('Profil actualizat!');loadPeople();}
  }
  async function vote(choice) {
    if (!current || busy) return;
    if (!session) {
      setAuthMode('signup');
      setAuthOpen(true);
      notify('Conectează-te pentru a vota.');
      return;
    }

    const profileId = current.id;
    setBusy(true);
    const { error } = await supabase.rpc('cast_vote', {
      target_profile: profileId,
      vote_choice: choice,
      voter_token: ''
    });
    setBusy(false);

    const voteErrorText = [error?.message, error?.details, error?.hint].filter(Boolean).join(' ').toLowerCase();
    const duplicateVote = error?.code === '23505' || voteErrorText.includes('duplicate key') || voteErrorText.includes('votes_target_profile_voter_id_key');

    if (duplicateVote) {
      setVotedProfileIds(ids => ids.includes(profileId) ? ids : [...ids, profileId]);
      notify('Ai votat deja această persoană. Trecem la următoarea.');
      return;
    }
    if (error) {
      notify(error.message);
      return;
    }

    // Remove the voted profile from the visible queue immediately.
    // Keeping the same index selects the next unseen profile without reshuffling
    // the whole list or issuing another expensive discover_profiles request.
    setVotedProfileIds(ids => ids.includes(profileId) ? ids : [...ids, profileId]);
    const countField = choice === 'known' ? 'known_count' : 'unknown_count';
    const increment = person => person?.id === profileId
      ? { ...person, [countField]: Number(person[countField] || 0) + 1 }
      : person;
    setPeople(rows => rows.map(increment));
    setSearchResults(rows => rows.map(increment));
    setAdminProfiles(rows => rows.map(increment));
    setProfile(increment);
    setPublicProfile(increment);
    setForcedSurveyProfile(null);
    await loadLeaderboard();
    notify('Vot înregistrat!');
  }
  async function loadTournaments(){if(!supabase)return;setTournamentLoading(true);const {data,error}=await supabase.rpc('hof_tournament_state');setTournamentLoading(false);if(error){notify(error.message);return;}setTournaments(data||[]);}
  async function joinTournament(id){if(!session){setAuthMode('login');setAuthOpen(true);notify('Conectează-te pentru a te înscrie.');return;}setTournamentBusy(true);const {error}=await supabase.rpc('hof_tournament_join',{p_tournament_id:id});setTournamentBusy(false);if(error){notify(error.message);return;}await loadTournaments();notify('Te-ai înscris în turneu!');}
  async function voteTournamentMatch(match,profileId){if(!session){setAuthMode('login');setAuthOpen(true);notify('Conectează-te pentru a vota.');return;}setTournamentBusy(true);const {error}=await supabase.rpc('hof_tournament_vote',{p_match_id:match.id,p_selected_profile:profileId});setTournamentBusy(false);if(error){notify(error.message);return;}await loadTournaments();notify('Vot înregistrat!');}
  async function closeTournament(id){if(!canManageStaff)return;const reason=window.prompt('Motivul închiderii turneului:','Închis temporar de administrator.');if(reason===null)return;setTournamentBusy(true);const {error}=await supabase.rpc('hof_tournament_admin_close',{p_tournament_id:id,p_reason:reason});setTournamentBusy(false);if(error){notify(error.message);return;}await loadTournaments();notify('Turneul a fost închis.');}
  async function shareTournament(id){const url=location.origin+'/?page=tournaments&tournament='+encodeURIComponent(id);try{await navigator.clipboard.writeText(url);notify('Linkul turneului a fost copiat.');}catch{notify('Nu am putut copia linkul.');}}
  async function copyTournamentNotice(t,stage){const url=location.origin+'/?page=tournaments&tournament='+encodeURIComponent(t.id);const message=stage==='active'?`🔥 TURNEUL HALL OF FAME A ÎNCEPUT!\n\n${t.title} este acum LIVE. Intră pe site și votează confruntările: ${url}`:`🏆 ÎNSCRIERILE LA TURNEUL HALL OF FAME SUNT DESCHISE!\n\nTip: ${t.title}\nPremiu: ${String(t.prize_badge||'').replace(/ Tournament$/,'')}\nÎnscrie-te cât timp mai sunt locuri disponibile: ${url}`;try{await navigator.clipboard.writeText(message);notify(stage==='active'?'Anunțul de start a fost copiat.':'Anunțul de înscriere a fost copiat.');}catch{notify('Nu am putut copia anunțul.');}}
  async function createTournament(){if(!canManageTournaments)return;setTournamentBusy(true);const {data,error}=await supabase.rpc('hof_tournament_create',{p_tournament_type:newTournamentType,p_registration_minutes:Number(newTournamentMinutes),p_prize_coins:Number(newTournamentPrize)});setTournamentBusy(false);if(error){notify(error.message);return;}await loadTournaments();notify('Turneul a fost creat. Copiază linkul și anunțul pentru canalul comunității.');}
  async function castBattleVote(person) {
    if (!session) {
      setAuthMode('login');
      setAuthOpen(true);
      notify('Conectează-te pentru a vota în Battles.');
      return;
    }
    if (!battlePair || battlePair.length !== 2 || battleBusy || battleResults) return;
    setBattleBusy(true);
    const { data, error } = await supabase.rpc('cast_battle_vote', {
      p_profile_one: battlePair[0].id,
      p_profile_two: battlePair[1].id,
      p_selected_profile: person.id
    });
    setBattleBusy(false);
    const errorText = [error?.message,error?.details].filter(Boolean).join(' ').toLowerCase();
    if (errorText.includes('duplicate') || errorText.includes('already voted')) {
      notify('Ai votat deja această confruntare.');
      await loadNextBattle();
      return;
    }
    if (error) { notify(error.message); return; }
    const result = data?.[0];
    if (!result) { notify('Nu am putut încărca rezultatul confruntării.'); return; }
    setBattleResults({one:Number(result.profile_one_votes||0),two:Number(result.profile_two_votes||0)});
    notify('Vot înregistrat!');
  }
  async function reportCurrentSurvey() {
    if (!current) return;
    if (!session) {
      setAuthMode('signup');
      setAuthOpen(true);
      notify('Conectează-te pentru a raporta un sondaj.');
      return;
    }
    const reason = window.prompt('De ce raportezi acest sondaj?');
    if (reason === null) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 5) { notify('Scrie un motiv de cel puțin 5 caractere.'); return; }
    setBusy(true);
    const { error } = await supabase.rpc('submit_profile_report', {
      p_target_profile: current.id,
      p_reason: cleanReason
    });
    setBusy(false);
    if (error) notify(error.message);
    else notify('Raportul a fost trimis administratorilor.');
  }
  async function copyProfileLink(p) {
    setQrProfile(p);
  }
  async function copySharedProfileLink() {
    if (!qrProfile) return;
    const url=`${location.origin}/profile/${encodeURIComponent(qrProfile.username)}`;
    try { await navigator.clipboard.writeText(url); notify('Linkul profilului a fost copiat.'); }
    catch { notify('Nu am putut copia linkul.'); }
  }
  async function downloadProfileQr() {
    if (!qrProfile) return;
    const url=`${location.origin}/profile/${encodeURIComponent(qrProfile.username)}`;
    const qrUrl=`https://api.qrserver.com/v1/create-qr-code/?size=640x640&format=png&data=${encodeURIComponent(url)}`;
    try {
      const response=await fetch(qrUrl);
      if (!response.ok) throw new Error('QR download failed');
      const objectUrl=URL.createObjectURL(await response.blob());
      const anchor=document.createElement('a');
      anchor.href=objectUrl;
      anchor.download=`hall-of-fame-${qrProfile.username}-qr.png`;
      anchor.click();
      window.setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
    } catch { notify('Nu am putut salva codul QR. Încearcă din nou.'); }
  }
  function openReportedSurvey(profileId) {
    const person = adminProfiles.find(p => p.id === profileId);
    if (!person) { notify('Profilul raportat nu a fost găsit.'); return; }
    setForcedSurveyProfile(person);
    setIndex(0);
    setPage('discover');
    setMobileMenu(false);
    window.history.pushState({},'', '/');
    window.scrollTo(0,0);
  }
  async function openProfileSurvey(person) {
    if(person.survey_opt_in!==true){notify('Această persoană nu a activat participarea la sondaje.');return;}
    if (!session) {
      setAuthMode('login');
      setAuthOpen(true);
      notify('Conectează-te pentru a vota la acest sondaj.');
      return;
    }
    if (person.id === session.user.id) {
      notify('Nu poți vota propriul sondaj.');
      return;
    }
    let hasVoted = votedProfileIds.includes(person.id);
    if (!voteHistoryLoaded) {
      const { data, error } = await supabase.rpc('get_voted_profile_ids');
      if (error) { notify(error.message); return; }
      const ids = (data || []).map(row => row.target_profile);
      setVotedProfileIds(ids);
      hasVoted = ids.includes(person.id);
    }
    if (hasVoted) {
      notify('Ai votat deja acest sondaj!');
      return;
    }
    if (person.is_banned) { notify('Acest sondaj nu este disponibil.'); return; }
    if (person.discover_hidden_until && new Date(person.discover_hidden_until).getTime() > Date.now()) {
      notify('Acest sondaj este ascuns momentan.');
      return;
    }
    setForcedSurveyProfile(person);
    setIndex(0);
    setPage('discover');
    setMobileMenu(false);
    window.history.pushState({},'', '/');
    window.scrollTo(0,0);
  }
  async function adminCall(fn,args,success) {
    setBusy(true); const {error}=await supabase.rpc(fn,args); setBusy(false);
    if(error)notify(error.message); else {
      await supabase.rpc('hof_admin_log_activity',{p_action:fn,p_target_id:args?.p_user_id||args?.p_report_id||null,p_details:args||{}});
      if (fn === 'reset_all_votes') { setVotedProfileIds([]); setIndex(0); }
      if (fn === 'admin_reset_profile_votes') {
        const { data, error: historyError } = await supabase.rpc('get_voted_profile_ids');
        if (!historyError) setVotedProfileIds((data || []).map(row => row.target_profile));
        setIndex(0);
      }
      notify(success);await loadAdmin();await loadPeople();
    }
  }
  async function resetBattleVotes() {
    if (!owner || !confirm('Resetezi toate voturile Battles? Această acțiune nu poate fi anulată.')) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_reset_battle_votes');
    setBusy(false);
    if (error) { notify(error.message); return; }
    await loadAdmin();
    notify('Toate voturile Battles au fost resetate.');
  }
  async function closeBattles() {
    if (!owner) return;
    const message = battleCloseMessage.trim();
    if (!message) { notify('Scrie mesajul care va apărea cât timp Battles este închis.'); return; }
    const closedUntil = new Date(Date.now() + Number(battleCloseHours) * 60 * 60 * 1000).toISOString();
    setBusy(true);
    const { error } = await supabase.rpc('admin_close_battles', {p_closed_until:closedUntil,p_message:message});
    setBusy(false);
    if (error) { notify(error.message); return; }
    await loadAdmin();
    notify('Battles a fost închis temporar.');
  }
  async function reopenBattles() {
    if (!owner) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_open_battles');
    setBusy(false);
    if (error) { notify(error.message); return; }
    await loadAdmin();
    if (page === 'battles') await loadNextBattle();
    notify('Battles a fost redeschis.');
  }
  async function addManualVotes(userId) {
    const values=manualVoteInputs[userId]||{};
    const known=Number(values.known||0);
    const unknown=Number(values.unknown||0);
    if(!Number.isSafeInteger(known)||!Number.isSafeInteger(unknown)||known<0||unknown<0||known+unknown===0){notify('Introdu cel puțin un număr pozitiv de voturi.');return;}
    setBusy(true);
    const {error}=await supabase.rpc('admin_add_manual_votes',{p_user_id:userId,p_known_votes:known,p_unknown_votes:unknown});
    setBusy(false);
    if(error){notify(error.message);return;}
    setManualVoteInputs(current=>({...current,[userId]:{known:'',unknown:''}}));
    await loadAdmin();
    await loadPeople();
    if(profile?.id===userId)setProfile(current=>current?{...current,known_count:Number(current.known_count||0)+known,unknown_count:Number(current.unknown_count||0)+unknown,rank_override:null}:current);
    if(publicProfile?.id===userId)setPublicProfile(current=>current?{...current,known_count:Number(current.known_count||0)+known,unknown_count:Number(current.unknown_count||0)+unknown,rank_override:null}:current);
    notify('Voturile au fost adăugate. Rankul se actualizează automat.');
  }
  async function setDiscoverHidden(userId, durationHours) {
    const hiddenUntil = durationHours ? new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString() : null;
    setBusy(true);
    const { error } = await supabase.rpc('admin_set_discover_hidden', { p_user_id: userId, p_hidden_until: hiddenUntil });
    setBusy(false);
    if (error) { notify(error.message); return; }
    await loadAdmin();
    await loadPeople();
    if (profile?.id === userId) setProfile(current => current ? { ...current, discover_hidden_until: hiddenUntil } : current);
    if (publicProfile?.id === userId) setPublicProfile(current => current ? { ...current, discover_hidden_until: hiddenUntil } : current);
    notify(hiddenUntil ? 'Profil ascuns temporar din votare.' : 'Profilul este din nou disponibil la votare.');
  }
  async function setVerifiedStatus(userId, enabled) { setBusy(true); const {error}=await supabase.rpc('hof_founder_set_verified',{p_user_id:userId,p_verified:enabled}); setBusy(false); if(error){notify(error.message);return;} await loadAdmin(); await loadPeople(); if(profile?.id===userId)setProfile(current=>current?{...current,is_verified:enabled}:current); if(publicProfile?.id===userId)setPublicProfile(current=>current?{...current,is_verified:enabled}:current); notify(enabled?'Cont verificat.':'Verificare retrasă.'); }
  async function setStaffStatus(userId, enabled) {
    setBusy(true);
    const { error } = await supabase.rpc('admin_set_staff', { p_user_id: userId, p_is_staff: enabled });
    setBusy(false);
    if (error) { notify(error.message); return; }
    await supabase.rpc('hof_admin_log_activity',{p_action:enabled?'staff_granted':'staff_removed',p_target_id:userId,p_details:{is_staff:enabled}});
    await loadAdmin();
    await loadPeople();
    if (profile?.id === userId) setProfile(current => current ? { ...current, is_staff: enabled } : current);
    if (publicProfile?.id === userId) setPublicProfile(current => current ? { ...current, is_staff: enabled } : current);
    notify(enabled ? 'Staff acordat.' : 'Gradul staff eliminat.');
  }
  async function setSupporterStatus(userId, enabled) {
    setBusy(true);
    const {error}=await supabase.rpc('admin_set_supporter',{p_user_id:userId,p_is_supporter:enabled});
    setBusy(false);
    if(error){notify(error.message);return;}
    await loadAdmin();
    await loadPeople();
    if(profile?.id===userId)setProfile(current=>current?{...current,is_supporter:enabled}:current);
    if(publicProfile?.id===userId)setPublicProfile(current=>current?{...current,is_supporter:enabled}:current);
    if(forcedSurveyProfile?.id===userId)setForcedSurveyProfile(current=>current?{...current,is_supporter:enabled}:current);
    notify(enabled?'Rolul de susținător a fost acordat.':'Rolul de susținător a fost retras.');
  }
  async function createPasswordResetLink(userId){
    if(!owner&&!cofounder){notify('Doar fondatorul și co-fondatorul pot reseta parole.');return;}
    if(!confirm('Generezi un link de resetare a parolei pentru acest cont? Linkul va fi valabil o singură utilizare.'))return;
    setPasswordResetBusyId(userId);
    const {data,error}=await supabase.functions.invoke('admin-password-reset-link',{body:{user_id:userId}});
    setPasswordResetBusyId(null);
    if(error||data?.error){notify(data?.error||error?.message||'Nu am putut genera linkul.');return;}
    try{await navigator.clipboard.writeText(data.action_link);notify('Linkul de resetare a fost copiat. Trimite-l în privat proprietarului contului.');}
    catch{window.prompt('Copiază linkul și trimite-l în privat proprietarului contului:',data.action_link);}
  }
  async function signOut(){await supabase.auth.signOut();setProfile(null);setAdmin(false);go('discover');}

  const PersonLink = ({p}) => <button className="profile-open-link" onClick={()=>openPublicProfile(p.username)}>{imageOf(p)?<img src={imageOf(p)} alt="" loading="lazy" decoding="async"/>:<div className="rank-avatar">{initials(p.display_name)}</div>}</button>;

  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={()=>go('discover')}><img className="brand-logo" src="/hall-of-fame-logo.png" alt="HALL OF FAME"/></button>
      <nav className="desktop-nav">
        <button className={page==='discover'?'active':''} onClick={()=>go('discover')}><Compass size={17}/> Acasă</button>
        <button className={page==='tournaments'?'active':''} onClick={()=>go('tournaments')}><Trophy size={17}/> Turnee</button>
        <button className={page==='clans'?'active':''} onClick={()=>go('clans')}><Users size={17}/> Clanuri</button>
        {(owner||cofounder)&&<button className={page==='clan-admin'?'active':''} onClick={()=>go('clan-admin')}><Shield size={17}/> Admin clanuri</button>}
        <button className={page==='ranking'?'active':''} onClick={()=>go('ranking')}><Trophy size={17}/> Clasament</button>
        <button className={page==='search'?'active':''} onClick={()=>go('search')}><Search size={17}/> Căutare</button>
        <button className={page==='store'?'active':''} onClick={()=>go('store')}><ShoppingBag size={17}/> HOF Store</button>
      </nav>
      <a className="instagram-channel-link" href="https://www.instagram.com/channel/Aba0hhoAcnxdY8Ol/" target="_blank" rel="noopener noreferrer" title="Canal Instagram"><Instagram size={17}/><span>Canal Instagram</span></a>
      <div className="top-actions">
        <button className="search-trigger" onClick={()=>go('search')}><Search size={18}/><span>Caută persoane</span></button>{session&&<HofWalletPill session={session}/>}
 {session ? (
  <button className="avatar-button" onClick={() => go('profile')}>
    {imageOf(profile) ? <img src={imageOf(profile)} alt="" /> : <UserRound />}
  </button>
) : (
  <button className="login-button" onClick={() => {
    setAuthMode('login');
    setAuthOpen(true);
  }}>
    <LogIn size={16} /> Intră în cont
  </button>
)}
<button className="menu-button" onClick={() => setMobileMenu(!mobileMenu)}>
  <Menu />
</button>
      </div>
    </header>
    {mobileMenu&&<div className="mobile-nav"><button onClick={()=>go('discover')}>Descoperă</button><button onClick={()=>go('tournaments')}>Turnee</button><button onClick={()=>go('clans')}>Clanuri</button><button onClick={()=>go('ranking')}>Clasament</button><button onClick={()=>go('search')}>Căutare</button><button onClick={()=>go('store')}>HOF Store</button></div>}
    {tournamentAnnouncement&&<aside className={'tournament-global-alert alert-'+tournamentAnnouncement.kind} role="status" aria-live="polite"><div className="tournament-alert-icon"><Trophy size={20}/></div><div className="tournament-alert-copy"><strong>{tournamentAnnouncement.title}</strong><span>{tournamentAnnouncement.message}</span></div><button className="tournament-alert-action" onClick={()=>{go('tournaments');setTournamentAnnouncement(null);}}>{tournamentAnnouncement.kind==='registration'?'ÎNSCRIE-TE ACUM':'VEZI TURNEUL'} <ChevronRight size={15}/></button><button className="tournament-alert-close" aria-label="Închide notificarea" onClick={()=>setTournamentAnnouncement(null)}><X size={17}/></button></aside>}
    <main key={page} className="hof-page-transition">
      {!configured&&<div className="setup-banner">Configurează Supabase pentru conturi și date reale.</div>}
      {pendingVerificationEmail ? <section className="content-page verification-page"><div className="eyebrow">VERIFICARE EMAIL</div><h1>Verifică <span>emailul.</span></h1><p>Am trimis un link de confirmare la <strong>{pendingVerificationEmail}</strong>. Verifică inboxul și folderul Spam/Junk, apoi deschide linkul din mesaj pentru a continua.</p><button className="primary-button" onClick={()=>{window.localStorage.removeItem("hof_pending_verification_email");setPendingVerificationEmail("");setAuthMode("login");setAuthOpen(true);}}>Înapoi la conectare</button></section> : needsProfile?<section className="profile-setup"><div className="eyebrow">BINE AI VENIT ÎN COMUNITATE</div><h1>Construiește-ți <span>profilul.</span></h1><p>Completează toate câmpurile pentru a apărea în Hall of Fame.</p>
        <form className="edit-form" onSubmit={saveProfile}>
          <label>Nume afișat<input name="display_name" required minLength="2" defaultValue={profile?.display_name||''}/></label>
          <label>Username Instagram<input name="username" required pattern="[a-zA-Z0-9._]{3,24}" placeholder="username-ul tău, fără @" defaultValue={profile?.username||''}/></label>
          <label>Oraș<select name="city" required defaultValue={profile?.city||''}>
            <option value="">Alege orașul...</option>
            {profile?.city && !cityData.cities.includes(profile.city) && <option value={profile.city}>{profile.city} (oraș salvat)</option>}
            {cityData.cities.map(city=><option key={city} value={city}>{city}</option>)}
          </select></label>
          <label>Temă profil<select name="profile_theme" defaultValue={profile?.profile_theme||"midnight"}><option value="midnight">Midnight</option><option value="ocean">Ocean</option><option value="forest">Forest</option><option value="sunset">Sunset</option></select></label><label>Culoare accent<select name="profile_accent" defaultValue={profile?.profile_accent||"violet"}><option value="violet">Violet</option><option value="blue">Albastru</option><option value="green">Verde</option><option value="gold">Auriu</option><option value="pink">Roz</option></select></label><ProfileCosmeticEditor session={session}/>
          <label>Fotografie<input name="avatar" type="file" accept="image/png,image/jpeg,image/webp" required={!profile?.avatar_url}/></label>
          <button className="primary-button" disabled={busy}>{busy?<LoaderCircle className="spin"/>:'Salvează profilul'}</button>
        </form></section>
      : page==='discover' && session && !forcedSurveyProfile && voteHistoryLoaded && votingPeople.length===0?<section className="content-page survey-finished"><p>Ai terminat sondajele, asteapta altele sa votezi din nou</p></section>
      : page==='discover' && session && !forcedSurveyProfile && !voteHistoryLoaded?<section className="content-page survey-finished"><p>Se încarcă sondajele...</p></section>
      :page==='discover'?<section className="content-page home-dashboard">
        <div className="home-welcome"><div className="home-welcome-copy"><div className="eyebrow"><span className="live-dot"/> HALL OF FAME · COMMUNITY</div><h1>Locul unde <span>contezi.</span></h1><p>Descoperă comunitatea, urmărește oamenii care se remarcă și construiește-ți propriul loc în Hall of Fame.</p><div className="home-actions"><button className="primary-button" onClick={()=>go('ranking')}><Crown size={17}/> Vezi clasamentul</button><button className="outline-button" onClick={()=>go('search')}><Search size={17}/> Explorează membri</button></div></div><div className="home-welcome-mark"><div className="home-orbit orbit-one"/><div className="home-orbit orbit-two"/><div className="home-crown"><Crown size={54}/></div><span>HOF / 2027</span></div></div>
        <div className="home-stat-grid"><button className="home-stat-card" onClick={()=>go('ranking')}><span className="home-stat-icon"><Crown size={18}/></span><strong>{leaderboardProfiles.length.toLocaleString('ro-RO')}</strong><small>MEMBRI ÎN TOP</small><span className="home-stat-link">Deschide topul <ChevronRight size={14}/></span></button><button className="home-stat-card" onClick={()=>go('clans')}><span className="home-stat-icon"><Users size={18}/></span><strong>{clans.length.toLocaleString('ro-RO')}</strong><small>CLANURI</small><span className="home-stat-link">Găsește echipa <ChevronRight size={14}/></span></button><button className="home-stat-card" onClick={()=>go('tournaments')}><span className="home-stat-icon"><Trophy size={18}/></span><strong>{tournaments.filter(t=>['registration','active'].includes(t.status)).length.toLocaleString('ro-RO')}</strong><small>TURNEE ACTIVE</small><span className="home-stat-link">Vezi competițiile <ChevronRight size={14}/></span></button></div>
        <div className="home-section-heading"><div><span>PE RADAR</span><h2>Oameni de urmărit.</h2><p>Profiluri care fac parte din comunitate.</p></div><button className="home-text-action" onClick={()=>go('ranking')}>Tot clasamentul <ChevronRight size={16}/></button></div>
        {leaderboardProfiles.length?<div className="home-featured-grid">{leaderboardProfiles.slice(0,3).map((person,i)=><button className="home-featured-card" key={person.id} onClick={()=>openPublicProfile(person.username)}><span className="home-featured-number">0{i+1}</span><div className="home-featured-avatar">{imageOf(person)?<img src={imageOf(person)} alt="" loading="lazy" decoding="async"/>:<span>{initials(person.display_name)}</span>}</div><div className="home-featured-info"><strong>{person.display_name}</strong><small>@{person.username} · {person.city}</small><RankBadge person={person}/></div><ChevronRight className="home-featured-arrow" size={18}/></button>)}</div>:<div className="home-empty">Comunitatea se pregătește. Revino în curând pentru a descoperi membrii.</div>}
        <div className="home-bottom-promo"><div><span>FĂ PARTE DIN POVESTE</span><h2>Profilul tău merită<br/>un loc aici.</h2><p>Personalizează-ți profilul și fă-te remarcat în comunitate.</p></div><button className="primary-button" onClick={()=>session?go('profile'):(setAuthMode('signup'),setAuthOpen(true))}>{session?'Deschide profilul':'Creează cont'} <ChevronRight size={16}/></button></div>
      </section>:page==='tournaments'?<section className="content-page tournaments-page"><div className="eyebrow"><Trophy size={15}/> HALL OF FAME TOURNAMENTS</div><h1>Competiție <span>în timp real.</span></h1>{tournamentLoading&&!tournaments.length?<div className="empty-state"><LoaderCircle className="spin" size={22}/> Se încarcă turneele...</div>:tournaments.filter(t=>!(t.status==='finished'&&!t.winner_profile_id&&Number(t.participant_count)<2)).length?tournaments.filter(t=>!(t.status==='finished'&&!t.winner_profile_id&&Number(t.participant_count)<2)).map(t=>{const matches=Array.isArray(t.round_matches)?t.round_matches:[],currentMatches=matches.filter(m=>Number(m.round_no)===Number(t.current_round)),deadline=t.status==='registration'?t.registration_ends_at:t.status==='results'?t.results_ends_at:t.phase_ends_at;const phaseLabel=t.status==='registration'?'ÎNSCRIERI DESCHISE':t.status==='active'?'RUNDA '+t.current_round+'/'+t.total_rounds:t.status==='results'?'CÂȘTIGĂTORUL TURNEULUI':'TURNEU ÎNCHEIAT';return <article className="tournament-card" key={t.id}><div className="tournament-card-head"><div><div className="eyebrow">TURNEU HALL OF FAME</div><h2>{t.title}</h2><span className="tournament-prize">{String(t.prize_badge||"").replace(/ Tournament$/,"")}</span></div><button className="outline-button" onClick={()=>shareTournament(t.id)}><Copy size={14}/> Distribuie</button></div><div className="tournament-meta"><span>{phaseLabel}</span><b>{t.participant_count}/32 participanți</b><b>{t.vote_count} voturi</b></div>{deadline&&<div className="tournament-timer"><span>{t.status==='registration'?'Înscrierile se închid în':t.status==='results'?'Următorul turneu începe în':'Runda se încheie în'}</span><strong>{battleCountdownText(deadline,tournamentClockNow,false)}</strong></div>}{t.status==='registration'&&<div className="tournament-signup">{t.my_registered?<span className="tournament-joined"><Check size={15}/> Ești înscris în turneu</span>:<button className="primary-button" disabled={tournamentBusy||t.participant_count>=32} onClick={()=>joinTournament(t.id)}>Înscrie-mă în turneu</button>}<small>După încheierea înscrierilor, turneul pornește automat.</small></div>}{t.status==='active'&&<div className="tournament-round"><h3>Runda curentă</h3>{currentMatches.length?currentMatches.map(m=><div className="tournament-match" key={m.id}><div className="tournament-contender">{m.avatar_a?<img src={m.avatar_a} alt="" loading="lazy" decoding="async"/>:<span>{initials(m.name_a)}</span>}<b>{m.name_a||'Participant'}</b><strong>{m.votes_a}</strong></div><span className="tournament-vs">VS</span><div className="tournament-contender">{m.avatar_b?<img src={m.avatar_b} alt="" loading="lazy" decoding="async"/>:<span>{initials(m.name_b)}</span>}<b>{m.name_b||'BYE'}</b><strong>{m.votes_b}</strong></div>{m.status==='active'&&m.profile_b&&<div className="tournament-vote-actions">{session?.user?.id&&(session.user.id===m.profile_a||session.user.id===m.profile_b)?<small>Nu poți vota runda în care participi.</small>:m.my_vote?<small>Ai votat deja această confruntare.</small>:<><button disabled={tournamentBusy} onClick={()=>voteTournamentMatch(m,m.profile_a)}>Votează {m.name_a}</button><button disabled={tournamentBusy} onClick={()=>voteTournamentMatch(m,m.profile_b)}>Votează {m.name_b}</button></>}</div>}{m.winner_profile_id&&<small className="tournament-match-winner">Câștigător: {m.winner_profile_id===m.profile_a?m.name_a:m.name_b}</small>}</div>):<div className="empty-state">Runda următoare se pregătește.</div>}</div>}{t.status==='results'&&<div className="tournament-winner"><span>🏆</span><h3>{t.winner_name?'Câștigător: '+t.winner_name:'Turneul s-a încheiat'}</h3><p>Felicitări! Insigna câștigată: {String(t.prize_badge||"").replace(/ Tournament$/,"")}</p></div>}{canManageStaff&&<div className="tournament-admin-inline"><small>ID: {t.id.slice(0,8)} · {matches.length} meciuri · {t.vote_count} voturi</small>{['registration','active','results'].includes(t.status)&&<button className="danger-button" disabled={tournamentBusy} onClick={()=>closeTournament(t.id)}>Închide turneul</button>}</div>}</article>; }):<div className="empty-state">Nu există turnee momentan. Se pregătește următorul turneu.</div>}</section>:page==='store'?<HofStore session={session} profile={profile}/>:page==='ranking'?<section className="content-page"><div className="eyebrow">HALL OF FAME</div><h1>Clasamentul <span>popularității.</span></h1><div className="ranking-switch"><button className={periodRanking==='week'?'active':''} onClick={()=>{setPeriodRanking('week');loadPeriodRanking('week')}}>Top săptămânal</button><button className={periodRanking==='month'?'active':''} onClick={()=>{setPeriodRanking('month');loadPeriodRanking('month')}}>Top lunar</button><button className={periodRanking==='all'?'active':''} onClick={()=>setPeriodRanking('all')}>All time</button></div>{periodRanking==='all'?<div className="leaderboard">{leaderboardProfiles.map((p,i)=><div className="leader-row" key={p.id}><span className="leader-place">#{p.leaderboard_position||i+1}</span><PersonLink p={p}/><div className="rank-name"><b>{p.display_name} <ClanTag person={p}/> <RankBadge person={p}/><FounderBadge person={p}/><CofounderBadge person={p}/><StaffBadge person={p}/><SupporterBadge person={p}/></b><span>{p.city}</span></div><strong>{p.known_count||0}</strong></div>)}</div>:<div className="leaderboard">{periodProfiles.map((p,i)=><div className="leader-row" key={p.user_id}><span className="leader-place">#{i+1}</span>{p.avatar_url?<img className="rank-avatar-image" src={p.avatar_url} alt="" loading="lazy" decoding="async"/>:<div className="rank-avatar">{initials(p.display_name)}</div>}<div className="rank-name"><b>{p.display_name} <ClanTag person={p}/> <VerifiedBadge person={p}/><RankBadge person={{known_count:p.votes,created_at:null}}/><FounderBadge person={p}/><CofounderBadge person={p}/><StaffBadge person={p}/><SupporterBadge person={p}/></b><span>{p.city} · @{p.username}</span></div><strong>{p.votes}</strong></div>)}</div>}</section>
      :page==='clans'?<section className="content-page clans-page">
        <div className="clash-clan-heading"><div className="eyebrow">HALL OF FAME COMMUNITY</div><h1>Clanuri <span>oficiale.</span></h1><p>Găsește-ți echipa. Construiește-ți propriul clan.</p></div>
        {clanInvitations.length>0&&<div className="clan-invitation-panel"><h2>Invitațiile tale</h2>{clanInvitations.map(inv=><article className="clan-invitation" key={inv.id}>{inv.logo_url&&<img src={inv.logo_url} alt=""/>}<div><b>{inv.clan_name} <span className="clan-tag">[{inv.clan_tag}]</span></b><small>Invitație de la {inv.inviter_name||'un membru'}</small></div><button className="primary-button" disabled={clanBusy||!!myClan} onClick={()=>respondClanInvite(inv.id,true)}>Acceptă</button><button className="outline-button" disabled={clanBusy} onClick={()=>respondClanInvite(inv.id,false)}>Refuză</button></article>)}</div>}
        {selectedClanId&&clans.find(c=>c.id===selectedClanId)?(()=>{const c=clans.find(x=>x.id===selectedClanId);const members=c.clan_members||[];const leader=clanProfiles.find(p=>p.id===c.leader_id)||people.find(p=>p.id===c.leader_id);const coLeaders=members.filter(m=>m.role==='co_leader'||m.role==='coleader');const regular=members.filter(m=>m.user_id!==c.leader_id&&m.role!=='co_leader'&&m.role!=='coleader');const personFor=id=>clanProfiles.find(p=>p.id===id)||people.find(p=>p.id===id);return <div className="clan-detail-screen"><button className="outline-button" onClick={()=>setSelectedClanId(null)}><ArrowLeft size={15}/> Înapoi la clanuri</button><div className="clash-clan-hero">{c.logo_url?<img src={c.logo_url} alt=""/>:<div className="clash-clan-emblem"><Shield size={34}/></div>}<div><span className="clan-tag">[{c.tag}]</span><h2>{c.name}</h2><p>{c.is_private?'🔒 Clan privat':'Clan public'} · {c.member_count}/20 membri</p></div></div><div className="clan-detail-share"><button className="outline-button" onClick={()=>shareClan(c)}><Copy size={14}/> Copiază linkul clanului</button></div><div className="clan-detail-description"><h3>Descriere</h3><p>{c.description||'Acest clan nu are încă o descriere.'}</p></div><div className="clan-detail-roles"><div><h3><Crown size={17}/> Lider</h3>{leader?<div className="clan-person-row">{imageOf(leader)?<img src={imageOf(leader)} alt=""/>:<div className="clan-person-placeholder">{initials(leader.display_name)}</div>}<div><b>{leader.display_name}</b><small>@{leader.username}</small></div></div>:<div className="clan-person-row clan-leader-missing"><div className="clan-person-placeholder"><Crown size={16}/></div><div><b>Liderul clanului</b><small>Profilul liderului nu este disponibil</small></div></div>}</div><div><h3><Shield size={17}/> Co-lideri</h3>{coLeaders.length?coLeaders.map(m=>{const p=personFor(m.user_id);return <div className="clan-person-row" key={m.user_id}>{p&&imageOf(p)?<img src={imageOf(p)} alt=""/>:<div className="clan-person-placeholder">{initials(p?.display_name||'CL')}</div>}<div><b>{p?.display_name||'Co-lider'}</b><small>{p?.username?'@'+p.username:'Co-lider'}</small></div></div>}):<p className="clan-empty-role">Nu există co-lideri momentan.</p>}</div></div><div className="clan-detail-members"><h3><Users size={17}/> Membri <span>{c.member_count}/20</span></h3>{regular.length?regular.map(m=>{const p=personFor(m.user_id);return <div className="clan-person-row" key={m.user_id}>{p&&imageOf(p)?<img src={imageOf(p)} alt=""/>:<div className="clan-person-placeholder">{initials(p?.display_name||'M')}</div>}<div><b>{p?.display_name||'Membru'}</b><small>{p?.username?'@'+p.username:'Membru'}</small></div></div>}):<p className="clan-empty-role">Încă nu sunt alți membri.</p>}</div>{session&&!myClan&&<div className="clan-detail-join">{clanLinkCode===c.invite_code?<button className="primary-button" disabled={clanBusy||c.member_count>=20} onClick={()=>joinClanByLink(clanLinkCode)}>{c.member_count>=20?'Clan complet':'Intră în clan'}</button>:c.is_private?'Acest clan este privat. Ai nevoie de un link de invitație.':<button className="primary-button" disabled={clanBusy||c.member_count>=20} onClick={()=>joinClan(c.id)}>{c.member_count>=20?'Clan complet':'Alătură-te clanului'}</button>}</div>}</div>})():myClan?<><div className="clan-detail-screen"><div className="clash-clan-hero">{myClan.logo_url?<img src={myClan.logo_url} alt=""/>:<div className="clash-clan-emblem"><Shield size={34}/></div>}<div><span className="clan-tag">[{myClan.tag}]</span><h2>{myClan.name}</h2><p>{myClan.member_count}/20 membri · {myClan.is_private?'🔒 Privat':'Public'}</p></div></div><p>{myClan.description||'Fără descriere.'}</p><button className="outline-button" onClick={()=>shareClan(myClan)}><Copy size={14}/> Copiază linkul clanului</button><div className="clan-notice clan-active">{myClan.member_count>=20?'Clanul a atins limita de 20 de membri.':'Mai poți adăuga '+(20-myClan.member_count)+' membri în clan.'}</div>
          {myClan.leader_id===session?.user?.id&&<div className="clan-invite-box"><h3>Invită membri în clan</h3><p>Caută după nume sau username și trimite o invitație privată.</p><input className="clan-field" value={clanInviteQuery} onChange={e=>searchClanInvitees(e.target.value)} placeholder="Caută utilizatorul..."/>{clanInviteResults.map(person=><div className="clan-invite-result" key={person.id}><span><b>{person.display_name}</b><small>@{person.username}</small></span><button className="primary-button" disabled={clanBusy} onClick={()=>sendClanInvite(person.id)}>Invită</button></div>)}</div>}
          {myClan.leader_id===session?.user?.id&&<div className="clan-manage-box"><h3>Setările clanului</h3><label className="clan-private-toggle"><input type="checkbox" checked={!!myClan.is_private} disabled={clanBusy} onChange={e=>setClanPrivacy(e.target.checked)}/> Clan privat — intrare doar pe bază de invitație</label><p>{myClan.is_private?'Doar persoanele invitate de tine pot intra.':'Oricine se poate alătura clanului dacă are loc.'}</p><h3>Membrii clanului</h3>{myClan.clan_members.filter(m=>m.user_id!==myClan.leader_id).map(m=>{const person=people.find(p=>p.id===m.user_id);return <div className="clan-member-manage" key={m.user_id}><span>{person?.display_name||'Membru'} {person?.username?'@'+person.username:''}</span><button className="danger-button" disabled={clanBusy} onClick={()=>kickClanMember(m.user_id)}>Elimină</button></div>;})}</div>}
          {myClan.leader_id===session?.user?.id&&<div className="clan-owner-actions"><h3>Editează clanul</h3><p>Numele, tagul, descrierea și poza pot fi schimbate oricând, fără cooldown.</p><label className="clan-file-picker"><input className="clan-file-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>setClanEditLogoFile(e.target.files?.[0]||null)}/><span className="clan-file-action">＋ Schimbă poza clanului</span><span className="clan-file-name">{clanEditLogoFile?.name||'Păstrează poza actuală dacă nu alegi alta'}</span></label><button className="primary-button" disabled={clanBusy} onClick={updateClanDetails}>Salvează modificările</button><button className="danger-button" disabled={clanBusy} onClick={deleteOwnClan}>Șterge clanul definitiv</button></div>}
          {myClan.leader_id!==session?.user?.id&&<button className="danger-button" disabled={clanBusy} onClick={leaveClan}>Părăsește clanul</button>}
        </div></>:<><div className="clan-choice-grid"><button className="clan-choice-card clan-choice-create" onClick={()=>setClanMode('create')}><span className="clan-choice-icon"><Crown size={27}/></span><b>Creează clan</b><small>Devino lider și construiește-ți propria echipă.</small><span className="clan-choice-arrow">→</span></button><button className="clan-choice-card clan-choice-join" onClick={()=>setClanMode('join')}><span className="clan-choice-icon"><Users size={27}/></span><b>Intră într-un clan</b><small>Descoperă clanurile comunității și alege-ți echipa.</small><span className="clan-choice-arrow">→</span></button><button className="clan-choice-card clan-choice-rank" onClick={()=>setClanMode('ranking')}><span className="clan-choice-icon"><Trophy size={27}/></span><b>Clasament clanuri</b><small>Vezi cele mai mari clanuri din comunitate.</small><span className="clan-choice-arrow">→</span></button></div>
          {clanMode==='create'&&<div className="clan-action-panel"><button className="text-link" onClick={()=>setClanMode('home')}><ArrowLeft size={14}/> Înapoi</button>{session?<form className="clan-create-form" onSubmit={createClan}><h2>Creează-ți clanul</h2><label>Numele clanului<input className="clan-field" name="clan_name" required minLength="3" maxLength="24" value={clanName} onChange={e=>setClanName(e.target.value)} placeholder="Ex: Shadow Wolves"/></label><label>Tag-ul clanului (3 caractere)<input className="clan-field" name="clan_tag" required minLength="3" maxLength="3" pattern="[A-Za-z0-9]{3}" value={clanTag} onChange={e=>setClanTag(e.target.value.toUpperCase())} placeholder="Ex: SWR"/></label><label>Descrierea clanului<textarea className="clan-field clan-description-field" name="clan_description" maxLength="500" value={clanDescription} onChange={e=>setClanDescription(e.target.value)} placeholder="Spune-le celorlalți despre clanul tău..."/></label><label>Logo-ul clanului (opțional)<span className="clan-file-picker"><input className="clan-file-input" type="file" name="clan_logo" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>setClanLogoFile(e.target.files?.[0]||null)}/><span className="clan-file-action">＋ Adaugă fișier</span><span className="clan-file-name">{clanLogoFile?.name||'Alege o imagine de pe dispozitiv'}</span></span></label><button className="primary-button" disabled={clanBusy}>{clanBusy?'Se creează...':'Creează clan'}</button><small>După creare, poți crea alt clan după 7 zile.</small></form>:<button className="primary-button" onClick={()=>{setAuthMode('login');setAuthOpen(true);}}>Conectează-te pentru a crea un clan</button>}</div>}
          {clanMode==='ranking'&&<div className="clan-action-panel"><button className="text-link" onClick={()=>setClanMode('home')}><ArrowLeft size={14}/> Înapoi</button><div className="clan-list"><h2><Trophy size={19}/> Clasamentul clanurilor</h2><p className="clan-ranking-subtitle">Se adună doar voturile „Cunoscut” primite de membrii fiecărui clan. Clanurile concurează după totalul acestor voturi.</p>{[...clans].sort((a,b)=>b.total_votes-a.total_votes||a.name.localeCompare(b.name)).map((c,index)=><article className="clan-card clash-clan-list-card clan-ranking-card" key={c.id}><span className="clan-ranking-position">#{index+1}</span><div className="clash-clan-mini">{c.logo_url?<img src={c.logo_url} alt=""/>:<Shield size={23}/>}</div><div className="clash-clan-card-copy"><h3>{c.name} <span className="clan-tag">[{c.tag}]</span></h3><strong className="clan-ranking-votes">{c.total_votes.toLocaleString('ro-RO')} voturi</strong><small>{c.member_count}/20 membri</small></div><button className="outline-button" onClick={()=>setSelectedClanId(c.id)}>Vezi clanul</button></article>)}</div></div>}
          {clanMode==='join'&&<div className="clan-action-panel"><button className="text-link" onClick={()=>setClanMode('home')}><ArrowLeft size={14}/> Înapoi</button><div className="clan-list"><h2>Clanuri disponibile</h2>{clans.length?clans.map(c=><article className="clan-card clash-clan-list-card" key={c.id}><div className="clash-clan-mini">{c.logo_url?<img src={c.logo_url} alt=""/>:<Shield size={23}/>}</div><div className="clash-clan-card-copy"><h3>{c.name} <span className="clan-tag">[{c.tag}]</span></h3><p>{c.description||'Fără descriere.'}</p><small>{c.member_count}/20 membri · {c.is_private?'🔒 Privat':'Public'}</small></div><button className="outline-button" onClick={()=>setSelectedClanId(c.id)}>Vezi clanul</button></article>):<div className="empty-state">Nu există încă clanuri.</div>}</div></div>}</>}
      </section>
      :page==='clan-admin'&&(owner||cofounder)?<section className="content-page clans-page"><div className="eyebrow">FOUNDER + CO-FOUNDER</div><h1>Administrare <span>clanuri.</span></h1>
        <div className="admin-stats"><div><Users/><b>{clanAdminRows.length}</b><span>Clanuri</span></div><div><Users/><b>{clanAdminRows.reduce((n,c)=>n+Number(c.member_count),0)}</b><span>Membri</span></div></div>
        {clanAdminRows.map(c=><article className="admin-report" key={c.id}><b>{c.name} [{c.tag}]</b><p>{c.member_count} membri · Lider: {c.leader_id}</p><small>Creat: {new Date(c.created_at).toLocaleString('ro-RO')}</small><button className="danger-button" onClick={()=>deleteClan(c.id)}>Șterge clanul</button></article>)}
        <button className="outline-button" onClick={loadClanAdmin}>Reîncarcă</button></section>
      :page==='search'?<section className="content-page"><div className="eyebrow">GĂSEȘTE PE CINEVA</div><h1>Căutare <span>conturi.</span></h1><div className="big-search"><Search/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nume, username Instagram sau oraș..."/></div><div className="search-results">{searchLoading?<div className="empty-state">Se caută conturi...</div>:searchResults.length?searchResults.map(p=><div className="leader-row" key={p.id}><PersonLink p={p}/><div className="rank-name"><b>{p.display_name} <RankBadge person={p}/><FounderBadge person={p}/><VerifiedBadge person={p}/><CofounderBadge person={p}/><SupporterBadge person={p}/><StaffBadge person={p}/></b><span className="search-person-meta"><InstagramHandle username={p.username}/><span>· {p.city}</span></span><LeaderboardPosition person={p}/></div><button className="text-link" onClick={()=>openPublicProfile(p.username)}>Profil</button></div>):query.trim()?<div className="empty-state">Nu am găsit conturi pentru această căutare.</div>:<div className="empty-state">Caută după nume, username sau oraș.</div>}</div></section>
      :page==='profile'?<section className="content-page"><div className="eyebrow">CONTUL TĂU</div><h1>Profilul <span>meu.</span></h1>{profile?<div className={"my-profile hof-profile-showcase theme-"+(profile.profile_theme||"midnight")+" accent-"+(profile.profile_accent||"violet")}><ProfileCosmeticLayer person={profile}/>{imageOf(profile)?<img src={imageOf(profile)} alt=""/>:<div className="placeholder-avatar">{initials(profile.display_name)}</div>}<h2>{profile.display_name} <ClanTag person={profile}/> <FounderBadge person={profile}/><VerifiedBadge person={profile}/><CofounderBadge person={profile}/><SupporterBadge person={profile}/><StaffBadge person={profile}/></h2><p className="profile-instagram-meta"><InstagramHandle username={profile.username}/><span>· {profile.city}</span></p><div className="public-profile-stats"><div><strong>{profile.known_count||0}</strong><span>Cunoscut</span></div><div><strong>{profile.unknown_count||0}</strong><span>Necunoscut</span></div></div><LeaderboardPosition person={profile} className="profile-position"/><RankProgress person={profile}/><div className="survey-preferences"><div><b>Participare la sondaje</b><small>{profile.survey_opt_in?'Profilul tău poate apărea în sondajele comunității.':'Profilul tău nu apare în sondajele comunității.'}</small></div><button className={profile.survey_opt_in?'outline-button':'primary-button'} disabled={surveyChoiceBusy} onClick={()=>setSurveyOptIn(!profile.survey_opt_in)}>{profile.survey_opt_in?'Dezactivează':'Activează sondajul'}</button></div>{hiddenDaysRemaining>0&&<div className="visibility-notice"><EyeOff size={17}/><div><strong>Sondajul tău este invizibil</strong><span>Mai este invizibil pentru încă {hiddenDaysRemaining} {hiddenDaysRemaining===1?'zi':'zile'}.</span></div></div>}<button className="primary-button" onClick={()=>setEditing(true)}>Editează profilul</button><button className="outline-button" onClick={()=>copyProfileLink(profile)}><QrCode size={16}/> Distribuie profilul</button><button className="outline-button" onClick={signOut}><LogOut size={16}/> Deconectare</button></div>:<p>Profil indisponibil.</p>}</section>
      :page==='public-profile'?<section className="content-page"><button className="outline-button" onClick={()=>go('discover')}><ArrowLeft/> Înapoi</button>{profileLoading?<p>Se încarcă...</p>:publicProfile?<div className={"my-profile public-profile-card hof-profile-showcase theme-"+(publicProfile.profile_theme||"midnight")+" accent-"+(publicProfile.profile_accent||"violet")}><ProfileCosmeticLayer person={publicProfile}/>{imageOf(publicProfile)?<img src={imageOf(publicProfile)} alt=""/>:<div className="placeholder-avatar">{initials(publicProfile.display_name)}</div>}<h1>{publicProfile.display_name} <ClanTag person={publicProfile}/> <FounderBadge person={publicProfile}/><VerifiedBadge person={publicProfile}/><CofounderBadge person={publicProfile}/><SupporterBadge person={publicProfile}/><StaffBadge person={publicProfile}/></h1><p className="profile-instagram-meta"><InstagramHandle username={publicProfile.username}/><span>· {publicProfile.city}</span></p><div className="public-profile-stats"><div><strong>{publicProfile.known_count||0}</strong><span>Cunoscut</span></div><div><strong>{publicProfile.unknown_count||0}</strong><span>Necunoscut</span></div></div><LeaderboardPosition person={publicProfile} className="profile-position"/><RankProgress person={publicProfile}/>{publicProfile.survey_opt_in&&<button className="primary-button" onClick={()=>openProfileSurvey(publicProfile)}><Check size={16}/> Votează sondajul</button>}<button className="outline-button" onClick={()=>copyProfileLink(publicProfile)}><QrCode size={16}/> Distribuie profilul</button></div>:<div className="empty-state">Profilul nu a fost găsit.</div>}</section>
      :page==='admin'?<section className="content-page admin-page">
        <div className="eyebrow"><Shield size={15}/> PANOU ADMINISTRATOR</div><h1>Admin <span>Panel.</span></h1>
        <div className="admin-tabs">{adminSections.map(([k,v])=><button className={adminTab===k?'active':''} onClick={()=>setAdminTab(k)}>{v}</button>)}</div>
        {adminTab==='overview'?<><div className="admin-stats"><div><Users/><b>{adminProfiles.length}</b><span>Profiluri</span></div><div><Flag/><b>{reports.length}</b><span>Rapoarte</span></div><div><Trophy/><b>{adminProfiles.reduce((n,p)=>n+Number(p.known_count||0)+Number(p.unknown_count||0),0)}</b><span>Voturi</span></div><div><ShieldAlert/><b>{banIds.length}</b><span>Suspendări</span></div><div><Compass/><b>{uniqueVisitorCount===null?'—':uniqueVisitorCount}</b><span>Vizitatori unici</span></div></div>
        </>        :adminTab==='coins'&&owner?<div className="admin-list">
          <section className="tournament-create-panel">
            <div className="eyebrow"><Coins size={14}/> FOUNDER ONLY</div>
            <h3>Acordă HOF Coins</h3>
            <p>Acordă manual monedă unui cont. Fiecare operațiune este salvată în istoricul tranzacțiilor și în jurnalul staff.</p>
            <div className="tournament-create-fields">
              <label>Utilizator
                <input type="text" list="admin-coin-users" value={adminCoinSearch} onChange={e=>{const value=e.target.value;setAdminCoinSearch(value);const match=adminProfiles.find(p=>`${p.display_name} · @${p.username}`.toLowerCase()===value.trim().toLowerCase());setAdminCoinUser(match?.id||'');}} placeholder="Caută după nume sau username..." autoComplete="off" />
                <datalist id="admin-coin-users">
                  {adminProfiles.map(p=><option key={p.id} value={`${p.display_name} · @${p.username}`} />)}
                </datalist>
              </label>
              <label>HOF Coins
                <input type="number" min="1" max="1000000" step="1" value={adminCoinAmount} onChange={e=>setAdminCoinAmount(e.target.value)} />
              </label>
              <label>Motiv
                <input type="text" maxLength="300" value={adminCoinReason} onChange={e=>setAdminCoinReason(e.target.value)} placeholder="Ex: recompensă comunitate" />
              </label>
              <button className="primary-button" disabled={adminCoinBusy||!adminCoinUser||!adminCoinReason.trim()} onClick={grantAdminHofCoins}><Coins size={15}/>{adminCoinBusy?'Se acordă...':'Acordă coins'}</button>
            </div>
          </section>
        </div>
        :adminTab==='tournaments'&&canManageTournaments?<div className="admin-list tournament-admin-list"><section className="tournament-create-panel"><div className="eyebrow"><Trophy size={14}/> CONTROL STAFF</div><h3>Creează un turneu</h3><p>Doar staff-ul poate porni turnee noi. Alege tipul competiției și perioada de înscriere.</p><div className="tournament-create-fields"><label>Tipul turneului<select value={newTournamentType} onChange={e=>setNewTournamentType(e.target.value)}><option value="⭐ Star Tournament">⭐ Star Tournament</option><option value="🌟 Rising Star Tournament">🌟 Rising Star Tournament</option><option value="💎 Diamond Tournament">💎 Diamond Tournament</option><option value="🔥 Fire Tournament">🔥 Fire Tournament</option><option value="⚡ MVP Tournament">⚡ MVP Tournament</option><option value="👑 Legend Tournament">👑 Legend Tournament</option><option value="🏆 Champion Tournament">🏆 Champion Tournament</option><option value="🎖️ Elite Tournament">🎖️ Elite Tournament</option><option value="🛡️ Veteran Tournament">🛡️ Veteran Tournament</option><option value="🥇 Gold Tournament">🥇 Gold Tournament</option></select></label><label>Premiu HOF Coins<select value={newTournamentPrize} onChange={e=>setNewTournamentPrize(e.target.value)}>{Array.from({length:40},(_,i)=>(i+1)*25).map(amount=><option key={amount} value={String(amount)}>{amount} HC</option>)}</select></label><label>Durata înscrierilor<select value={newTournamentMinutes} onChange={e=>setNewTournamentMinutes(e.target.value)}><option value="15">15 minute</option><option value="25">25 minute</option><option value="45">45 minute</option><option value="60">60 minute</option></select></label><button className="primary-button" disabled={tournamentBusy} onClick={createTournament}><Trophy size={15}/> {tournamentBusy?'Se creează...':'Creează turneu'}</button></div><div className="tournament-publish-help"><b>După creare:</b><span>1. Copiază linkul și anunțul de înscriere.</span><span>2. Postează mesajul pe canalul Discord al comunității.</span><span>3. Când statusul devine ACTIV, copiază anunțul de start și anunță participanții. Site-ul afișează și notificarea automată.</span></div></section><div className="admin-stats"><div><Trophy/><b>{tournaments.filter(t=>t.status==='active').length}</b><span>În desfășurare</span></div><div><Users/><b>{tournaments.reduce((n,t)=>n+Number(t.participant_count||0),0)}</b><span>Înscrieri</span></div><div><Flag/><b>{tournaments.reduce((n,t)=>n+Number(t.vote_count||0),0)}</b><span>Voturi turnee</span></div><div><Swords/><b>{tournaments.reduce((n,t)=>n+(Array.isArray(t.round_matches)?t.round_matches.length:0),0)}</b><span>Meciuri</span></div></div>{tournaments.length?tournaments.map(t=><article className="admin-report" key={t.id}><b>{t.title} · Insignă: {String(t.prize_badge||"").replace(/ Tournament$/,"")}</b><p>Status: {t.status} · Runda {t.current_round}/{t.total_rounds}</p><p>{t.participant_count} participanți · {t.vote_count} voturi · {(t.round_matches||[]).length} meciuri</p><small>Înscrierile se închid: {new Date(t.registration_ends_at).toLocaleString('ro-RO')}</small><div className="tournament-admin-actions"><button className="outline-button" onClick={()=>shareTournament(t.id)}><Copy size={14}/> Copiază linkul</button>{t.status==='registration'&&<button className="outline-button" onClick={()=>copyTournamentNotice(t,'registration')}>Copiază anunț înscrieri</button>}{t.status==='active'&&<button className="outline-button" onClick={()=>copyTournamentNotice(t,'active')}>Copiază anunț start</button>}{canManageStaff&&['registration','active','results'].includes(t.status)&&<button className="danger-button" disabled={tournamentBusy} onClick={()=>closeTournament(t.id)}>Închide turneul</button>}</div></article>):<div className="empty-state">Nu există turnee active. Creează primul turneu din formularul de mai sus.</div>}<button className="outline-button" onClick={loadTournaments}><RefreshCw size={15}/> Actualizează statisticile</button></div>:adminTab==='users'?<><div className="big-search"><Search/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Caută utilizator..."/></div><div className="admin-list">{adminProfiles.filter(p=>`${p.display_name} ${p.username} ${p.city}`.toLowerCase().includes(query.toLowerCase())).map(p=><article className="admin-user" key={p.id}><div className="admin-user-main">{imageOf(p)?<img src={imageOf(p)} alt="" loading="lazy" decoding="async"/>:<div className="rank-avatar">{initials(p.display_name)}</div>}<div><b>{p.display_name}</b>{owner&&banIds.includes(p.id)&&banEmails[p.id]&&<small className="suspended-email">{banEmails[p.id]}</small>}<small>@{p.username} · {p.city}</small><RankBadge person={p}/><FounderBadge person={p}/><VerifiedBadge person={p}/><CofounderBadge person={p}/><SupporterBadge person={p}/><StaffBadge person={p}/></div></div><div className="admin-actions">{(owner||cofounder)&&<button className="outline-button" disabled={passwordResetBusyId===p.id} onClick={()=>createPasswordResetLink(p.id)}>{passwordResetBusyId===p.id?'Se generează...':'Resetează parola'}</button>}{(owner||cofounder)&&<div className="admin-manual-votes"><label>Cunoscut<input type="number" min="0" step="1" placeholder="0" value={manualVoteInputs[p.id]?.known??''} onChange={e=>setManualVoteInputs(current=>({...current,[p.id]:{...(current[p.id]||{}),known:e.target.value}}))}/></label><label>Necunoscut<input type="number" min="0" step="1" placeholder="0" value={manualVoteInputs[p.id]?.unknown??''} onChange={e=>setManualVoteInputs(current=>({...current,[p.id]:{...(current[p.id]||{}),unknown:e.target.value}}))}/></label><button disabled={busy} onClick={()=>addManualVotes(p.id)}>Adaugă voturi</button></div>}{admin&&<button disabled={busy} onClick={()=>setSupporterStatus(p.id,!p.is_supporter)}>{p.is_supporter?'Retrage susținător':'Acordă susținător'}</button>}{p.discover_hidden_until&&new Date(p.discover_hidden_until).getTime()>clockNow?<button disabled={busy} onClick={()=>setDiscoverHidden(p.id,null)}>Arată la votare</button>:<select aria-label="Ascunde profilul din votare pentru" disabled={busy} defaultValue="" onChange={e=>setDiscoverHidden(p.id,Number(e.target.value))}><option value="">Ascunde din votare...</option><option value="1">1 oră</option><option value="24">24 de ore</option><option value="168">7 zile</option><option value="720">30 de zile</option></select>}{banIds.includes(p.id)?<button onClick={()=>adminCall('admin_remove_ban',{p_user_id:p.id},'Suspendare eliminată.')}>Deblochează</button>:<button className="danger-button" onClick={()=>{const reason=prompt('Motivul suspendării:');if(reason!==null)adminCall('admin_set_ban',{p_user_id:p.id,p_reason:reason},'Utilizator suspendat.');}}>Suspendă</button>}<button onClick={()=>{if(confirm(`Resetezi voturile pentru ${p.display_name}?`))adminCall('admin_reset_profile_votes',{p_user_id:p.id},'Voturile profilului au fost resetate.');}}><RotateCcw size={14}/> Reset voturi</button></div></article>)}</div>{owner&&<button className="outline-button" onClick={()=>{if(confirm('Resetezi voturile tuturor profilurilor? Această acțiune nu poate fi anulată.'))adminCall('reset_all_votes',{},'Toate voturile au fost resetate.')}}><RefreshCw size={15}/> Resetare globală voturi</button>}</>
        :adminTab==='activity'&&canManageStaff?<div className="admin-list">{staffActivity.length?staffActivity.map(item=><article className="admin-report" key={item.id}><b>{item.action}</b><p>Țintă: {item.target_id||'—'}</p><small>{new Date(item.created_at).toLocaleString('ro-RO')}</small><pre>{JSON.stringify(item.details,null,2)}</pre></article>):<div className="empty-state">Nu există încă activitate în jurnal.</div>}</div>
        :adminTab==='staff'&&canManageStaff?<><p>Poți acorda sau retrage gradul staff.</p><div className="big-search"><Search/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Caută persoană..."/></div><div className="admin-list">{adminProfiles.filter(p=>[p.display_name,p.username,p.city].some(value=>(value||'').toLowerCase().includes(query.toLowerCase()))).map(p=><article className="admin-user" key={p.id}><div className="admin-user-main">{imageOf(p)?<img src={imageOf(p)} alt="" loading="lazy" decoding="async"/>:<div className="rank-avatar">{initials(p.display_name)}</div>}<div><b>{p.display_name}</b><small>@{p.username} · {p.city}</small><FounderBadge person={p}/><CofounderBadge person={p}/><SupporterBadge person={p}/>{p.is_staff&&<StaffBadge person={p}/>}</div></div>{(owner||cofounder)&&<button disabled={busy} onClick={()=>setVerifiedStatus(p.id,!p.is_verified)}>{p.is_verified?'Retrage verificarea':'Verifică Instagram'}</button>}{p.id===session?.user?.id?<span>Tu</span>:(p.is_founder||p.is_cofounder)?<span>Rol protejat</span>:<button disabled={busy} onClick={()=>setStaffStatus(p.id,!p.is_staff)}>{p.is_staff?'Elimină staff':'Oferă staff'}</button>}</article>)}</div></>
:<div className="admin-list">{reports.map(r=>{const target=adminProfiles.find(p=>p.id===r.target_profile);const reporter=adminProfiles.find(p=>p.id===r.reporter_id);return <article className="admin-report" key={r.id}><b>Sesizare #{String(r.id).slice(0,8)}</b>{target&&<p>Persoană raportată: {target.display_name} (@{target.username}) <FounderBadge person={target}/><CofounderBadge person={target}/><SupporterBadge person={target}/><StaffBadge person={target}/></p>}{reporter&&<small>Raportat de: @{reporter.username} <FounderBadge person={reporter}/><CofounderBadge person={reporter}/><SupporterBadge person={reporter}/><StaffBadge person={reporter}/></small>}<p>{r.reason}</p><small>Status: {r.status}</small><div className="admin-actions">{target&&<button onClick={()=>openReportedSurvey(target.id)}>Vezi sondajul</button>}<button onClick={()=>adminCall('admin_resolve_report',{p_report_id:r.id,p_status:'reviewed'},'Raport marcat ca verificat.')}>Verificat</button><button onClick={()=>adminCall('admin_resolve_report',{p_report_id:r.id,p_status:'resolved'},'Raport rezolvat.')}>Rezolvat</button><button onClick={()=>{if(confirm('Ștergi definitiv acest raport?'))adminCall('admin_delete_report',{p_report_id:r.id},'Raportul a fost șters.');}}>Respinge</button></div></article>})}</div>}
        <button className="outline-button" onClick={loadAdmin}><RefreshCw size={15}/> Reîncarcă datele</button>
      </section>
      :null}
    </main>
    <nav className={"hof-bottom-nav"+(session&&(admin||owner||cofounder)?" has-admin":"")} aria-label="Navigare principală">
      <button className={page==='discover'?'active':''} onClick={()=>{go('discover');setMobileMenu(false);}}><Compass size={19}/><span>Acasă</span></button>
      <button className={page==='tournaments'?'active':''} onClick={()=>{go('tournaments');setMobileMenu(false);}}><Trophy size={19}/><span>Turnee</span></button>
      <button className={page==='clans'?'active':''} onClick={()=>{go('clans');setMobileMenu(false);}}><Users size={19}/><span>Clanuri</span></button>
      <button className={page==='ranking'?'active':''} onClick={()=>{go('ranking');setMobileMenu(false);}}><Crown size={19}/><span>Top</span></button>
      <button className={page==='store'?'active':''} onClick={()=>{go('store');setMobileMenu(false);}}><ShoppingBag size={19}/><span>Store</span></button>
      {(session&&(admin||owner||cofounder))&&<button className={page==='admin'?'active admin-nav-item':'admin-nav-item'} onClick={()=>{go('admin');setMobileMenu(false);}}><Shield size={19}/><span>Admin</span></button>}
    </nav>
    <footer><div className="footer-brand"><img src="/hall-of-fame-logo.png" alt=""/> HALL OF FAME</div><span>© 2026 HALL OF FAME</span></footer>
    {authOpen&&<div className="modal-backdrop" onClick={()=>setAuthOpen(false)}><div className="auth-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setAuthOpen(false)}>×</button><div className="brand-mark large"><Crown/></div><h2>{authMode==='signup'?'Intră în Hall of Fame':authMode==='forgot'?'Ai uitat parola?':authMode==='reset'?'Alege o parolă nouă':'Bine ai revenit'}</h2><p>{authMode==='signup'?'Creează-ți contul și fă-te cunoscut.':authMode==='forgot'?'Pentru resetarea parolei, contactează un membru staff.':authMode==='reset'?'Alege și confirmă parola nouă.':'Conectează-te la contul tău.'}</p>{authMode==='forgot'?<div className="forgot-staff-card"><div className="forgot-staff-icon"><Shield size={22}/></div><strong>Ai nevoie de ajutor?</strong><span>Contactează un membru staff pentru a-ți reseta parola.</span></div>:<form onSubmit={authSubmit}>{authMode!=='reset'&&<label>Email<input name="email" type="email" required autoComplete="email"/></label>}{authMode!=='forgot'&&<label>{authMode==='reset'?'Parolă nouă':'Parolă'}<input name="password" type="password" required minLength="6" autoComplete={authMode==='reset'?'new-password':authMode==='signup'?'new-password':'current-password'}/></label>}{authMode==='reset'&&<label>Confirmă parola nouă<input name="password_confirmation" type="password" required minLength="6" autoComplete="new-password"/></label>}<button className="primary-button" disabled={busy}>{busy?<LoaderCircle className="spin"/>:authMode==='signup'?'Creează cont':authMode==='forgot'?'Trimite linkul':authMode==='reset'?'Schimbă parola':'Conectează-te'}</button></form>}{authMode==='login'&&<button type="button" className="forgot-password" onClick={()=>setAuthMode('forgot')}>Ai uitat parola?</button>}{authMode==='signup'||authMode==='login'?<button className="switch-auth" onClick={()=>setAuthMode(authMode==='signup'?'login':'signup')}>{authMode==='signup'?'Ai deja cont? Conectează-te':'Nu ai cont? Înregistrează-te'}</button>:authMode==='forgot'?<button className="switch-auth" onClick={()=>setAuthMode('login')}>Înapoi la conectare</button>:null}</div></div>}
    {surveyChoiceOpen&&profile?.profile_complete&&profile.survey_opt_in===null&&<div className="modal-backdrop survey-choice-backdrop"><div className="auth-modal survey-choice-modal"><div className="brand-mark large"><Flag/></div><h2>Vrei să participi la sondajele Hall Of Fame?</h2><p>Alegi dacă profilul tău poate apărea în sondajele comunității și poate primi voturi. Poți schimba alegerea oricând din profil.</p><div className="survey-choice-actions"><button className="primary-button" disabled={surveyChoiceBusy} onClick={()=>setSurveyOptIn(true)}><Check size={16}/> Da, activează sondajul</button><button className="outline-button" disabled={surveyChoiceBusy} onClick={()=>setSurveyOptIn(false)}><X size={16}/> Nu doresc</button></div></div></div>}
    {qrProfile&&<div className="modal-backdrop" onClick={()=>setQrProfile(null)}><div className="share-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setQrProfile(null)}>×</button><div className="share-modal-icon"><QrCode size={22}/></div><h2>Distribuie profilul</h2><p>Scanează codul QR sau alege o opțiune de mai jos.</p><div className="profile-qr-image"><img src={`https://api.qrserver.com/v1/create-qr-code/?size=320x320&format=png&data=${encodeURIComponent(`${location.origin}/profile/${encodeURIComponent(qrProfile.username)}`)}`} alt={`Cod QR pentru profilul ${qrProfile.display_name}`}/></div><div className="share-modal-actions"><button className="primary-button" onClick={downloadProfileQr}><Download size={16}/> Salvează codul QR</button><button className="outline-button" onClick={copySharedProfileLink}><Copy size={16}/> Copiază linkul</button></div></div></div>}
    {notice&&<div className="toast">{notice}</div>}
    {session&&(admin||owner||cofounder)&&<button className="admin-fab" onClick={()=>go('admin')}><Shield size={17}/> Admin</button>}
    {session&&!banCheckComplete&&<div className="account-status-overlay"><div className="ban-checking"><LoaderCircle className="spin" size={24}/> Se verifică starea contului...</div></div>}
    {ownBan&&<div className="account-status-overlay"><section className="suspended-card"><div className="banned-symbol"><Ban size={48}/></div><div className="banned-word">BANNED</div><h1>Acest cont este suspendat</h1>{ownBan.reason&&<p>Motiv: {ownBan.reason}</p>}<button className="outline-button" onClick={signOut}><LogOut size={15}/> Deconectare</button></section></div>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
