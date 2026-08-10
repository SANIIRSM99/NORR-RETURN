import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCKKaOLZGbvmy1b1ymGrXhnEWW1rL5iXD8",
  projectId: "nd-return",
  storageBucket: "nd-return.firebasestorage.app",
  messagingSenderId: "47996468101"
};
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const state = {
  users: [], customers: [], items: [], fresh: [], old: [], fbr: [], archives: [],
  header: {summaryNumber:"",deliveryMan:"",bookerName:"",date:"",isSet:false},
  currentUser: JSON.parse(localStorage.getItem("noor_current_user") || "null"),
  route: "entry", type:"FRESH", draft: [], selectedCustomer:null, selectedItem:null,
  invoice:"", qty:"1", bonus:"0", rate:"", discount:"0", batch:"", expiry:"",
  fbrInvoice:"", fbrAmount:"", search:"", tableTab:0, editingItem:null
};
const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat("en-PK",{style:"currency",currency:"PKR",maximumFractionDigits:2}).format(Number(n)||0);
const esc = s => String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));
const clean = s => String(s||"").trim().toLowerCase().replace(/\s+/g," ");
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now()+"_"+Math.random().toString(36).slice(2);
function toast(msg){ $("toast").textContent=msg; $("toast").className="toast"; setTimeout(()=>$("toast").className="",2600); }
function totalFresh(){return state.fresh.reduce((a,x)=>a+lineTotal(x),0)}
function totalOld(){return state.old.reduce((a,x)=>a+lineTotal(x),0)}
function totalFbr(){return state.fbr.reduce((a,x)=>a+(Number(x.amount)||0),0)}
function grand(){return totalFresh()+totalOld()+totalFbr()}
function lineTotal(x){return (Number(x.returnQty)||0)*(Number(x.rate)||0)*(1-(Number(x.discountPercent)||0)/100)}
function datePK(){const d=new Date();return String(d.getDate()).padStart(2,"0")+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+d.getFullYear()}
function isAdmin(){return state.currentUser?.role==="ADMIN"}

function subscribeAll(){
  onSnapshot(collection(db,"app_users"), snap=>{state.users=snap.docs.map(d=>({id:d.id,...d.data()})); if(!state.users.length) seedAdmin(); render();});
  onSnapshot(collection(db,"customers_master"), snap=>{state.customers=snap.docs.map(d=>({id:d.id,...d.data()})); render();});
  onSnapshot(collection(db,"items_master"), snap=>{state.items=snap.docs.map(d=>({id:d.id,...d.data()})); render();});
  onSnapshot(collection(db,"returns_fresh"), snap=>{state.fresh=snap.docs.map(d=>({id:d.id,...d.data()})); render();});
  onSnapshot(collection(db,"returns_old"), snap=>{state.old=snap.docs.map(d=>({id:d.id,...d.data()})); render();});
  onSnapshot(collection(db,"returns_fbr"), snap=>{state.fbr=snap.docs.map(d=>({id:d.id,...d.data()})); render();});
  onSnapshot(collection(db,"day_summaries"), snap=>{state.archives=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)); render();});
  onSnapshot(doc(db,"system_config","master_config"), snap=>{
    if(snap.exists()){
      const d=snap.data();
      if(d.summaryHeader) state.header={...state.header,...d.summaryHeader};
      renderHeader();
    }
  });
}
async function seedAdmin(){
  await setDoc(doc(db,"app_users","admin_default"),{name:"System Admin",username:"admin",password:"admin123",role:"ADMIN",isActive:true,createdAt:Date.now()});
}
async function loadFallback(){
  if(state.customers.length && state.items.length)return;
  try{
    const c=await fetch("data/customer_name.json").then(r=>r.json());
    if(!state.customers.length) state.customers=c.map(x=>({city:String(x["CITY NAME"]||"").trim(),area:String(x["AREA NAME"]||"").trim(),code:Number(x["CUSTOMER CODE"]||0),name:String(x["CUSTOMER NAME"]||"").trim()})).filter(x=>x.name);
    const obj=await fetch("data/CSV_ITEM.json").then(r=>r.json());
    if(!state.items.length) Object.entries(obj).forEach(([company,arr])=>arr.forEach(x=>{const item={company:company.trim(),code:Number(x["ITEM CODE"]||0),name:String(x["ITEM NAME"]||"").trim(),rate:Number(x["RATE"]||0),batch:String(x["BATCH"]||"")}; if(item.name)state.items.push(item)}));
    render();
  }catch(e){}
}
function render(){
  $("loading").classList.add("hidden");
  if(!state.currentUser){$("loginView").classList.remove("hidden");$("appView").classList.add("hidden");return}
  $("loginView").classList.add("hidden");$("appView").classList.remove("hidden"); renderHeader();
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.route===state.route));
  const main=$("mainContent");
  if(state.route==="entry") main.innerHTML=entryHTML();
  if(state.route==="table") main.innerHTML=tableHTML();
  if(state.route==="report") main.innerHTML=reportHTML();
  if(state.route==="admin") main.innerHTML=isAdmin()?adminHTML():loginRequiredAdminHTML();
  bindRoute();
}
function renderHeader(){
  const h=state.header;
  $("summaryText").innerHTML=h.isSet&&h.summaryNumber?`Summ # ${esc(h.summaryNumber)} | Del: ${esc(h.deliveryMan)}<br><small>Booker: ${esc(h.bookerName)} • Date: ${esc(h.date)}</small>`:"⚠️ Summary Info NOT SET (Tap to Set)";
}
function selectCustomer(id){
  const c=state.customers.find(x=>String(x.id||"")===String(id)); if(!c)return;
  state.selectedCustomer=c;
}
function selectItem(id){
  const x=state.items.find(i=>String(i.id||"")===String(id)); if(!x)return;
  state.selectedItem=x; state.rate=x.rate>0?String(x.rate):"0";
}
function customerOptions(){
  return state.customers.map((c,i)=>`<option value="${esc(c.id||i)}">${esc(c.name)} (${c.code}) — ${esc(c.city)} | ${esc(c.area)}</option>`).join("");
}
function itemOptions(){
  return state.items.map((x,i)=>`<option value="${esc(x.id||i)}">${esc(x.name)} (Code: ${x.code}) — ${esc(x.company)} | Rs. ${x.rate}</option>`).join("");
}
function entryHTML(){
  const t=state.type;
  const disc=Number(state.discount)||0, r=Number(state.rate)||0, net=r*(1-disc/100);
  return `<section class="card section-card">
    <div class="section-title">Select Return Type / Section</div>
    <div class="chips">
      <button class="chip ${t==="FRESH"?"active fresh":""}" data-type="FRESH">Fresh Return</button>
      <button class="chip ${t==="OLD"?"active old":""}" data-type="OLD">Old Return</button>
      <button class="chip ${t==="FBR"?"active fbr":""}" data-type="FBR">FBR Full Bill</button>
    </div>
  </section>
  ${t!=="FBR"?itemReturnFormHTML(t,r,net):fbrFormHTML()}
  ${state.draft.length?draftHTML():""}`;
}
function itemReturnFormHTML(t,r,net){
  const c=state.selectedCustomer,x=state.selectedItem;
  return `<section class="card section-card">
    <div class="section-title"><span>🧾 ${t==="FRESH"?"Fresh Return Form":"Old Return Form"}</span><span class="badge ${t==="FRESH"?"fresh":"old"}">${t==="FRESH"?"AUTO RATE":"MANUAL RATE & BATCH"}</span></div>
    <label>Invoice Number *<input id="invoice" value="${esc(state.invoice)}" placeholder="e.g. INV-8890"></label>
    <label>Select Customer *
      <input id="custSearch" list="customerList" placeholder="Search and select Customer..." value="${esc(c?.name||"")}">
      <datalist id="customerList">${customerOptions()}</datalist>
    </label>
    ${c?`<div class="locked">🔒 <b>Auto-Locked City: ${esc(c.city)}</b>Code: ${c.code} | Area: ${esc(c.area)}</div>`:""}
    <label>Select Item Name *
      <input id="itemSearch" list="itemList" placeholder="Search and select Item..." value="${esc(x?.name||"")}">
      <datalist id="itemList">${itemOptions()}</datalist>
    </label>
    ${x?`<div class="locked">🔒 <b>Auto-Locked Company: ${esc(x.company)}</b>Item Code: ${x.code} | List Rate: Rs. ${x.rate}</div>`:""}
    <div class="grid2"><label>Return Qty *<input id="qty" type="number" min="1" value="${esc(state.qty)}"></label><label>Bonus Qty<input id="bonus" type="number" min="0" value="${esc(state.bonus)}"></label></div>
    <div class="grid2"><label>${t==="FRESH"?"List Rate *":"Rate *"}<input id="rate" type="number" step="0.01" value="${esc(state.rate)}" placeholder="Rate"></label><label>Discount %<input id="discount" type="number" step="0.01" value="${esc(state.discount)}"></label></div>
    ${r>0?`<div class="preview"><span>${disc>0?`Net Rate after ${disc}% Disc:`:"Net Effective Rate:"}</span><b>Rs. ${net.toFixed(2)}</b></div>`:""}
    ${t==="OLD"?`<div class="grid2"><label>Batch # *<input id="batch" value="${esc(state.batch)}" placeholder="e.g. B-9021"></label><label>Expiry (MM/YY) *<input id="expiry" value="${esc(state.expiry)}" placeholder="e.g. 12/26"></label></div>`:""}
    <button id="addDraft" class="btn primary full">➕ ADD ITEM TO CUSTOMER DRAFT</button>
  </section>`;
}
function fbrFormHTML(){
  const c=state.selectedCustomer;
  return `<section class="card section-card">
    <div class="section-title" style="color:var(--purple)">🧾 FBR Full Bill Return Form</div>
    <p class="muted" style="font-size:12px">Record full invoice return amount directly attached to customer.</p>
    <label>FBR Invoice Number *<input id="fbrInvoice" value="${esc(state.fbrInvoice)}" placeholder="e.g. FBR-1002"></label>
    <label>Select Customer *
      <input id="fbrCustSearch" list="fbrCustomerList" placeholder="Search and select Customer..." value="${esc(c?.name||"")}">
      <datalist id="fbrCustomerList">${customerOptions()}</datalist>
    </label>
    ${c?`<div class="locked" style="background:var(--purple-soft)">🔒 <b style="color:var(--purple)">Auto-Locked City: ${esc(c.city)}</b>Code: ${c.code} | Area: ${esc(c.area)}</div>`:""}
    <label>Total FBR Invoice Amount (PKR) *<input id="fbrAmount" type="number" step="0.01" value="${esc(state.fbrAmount)}" placeholder="e.g. 15400"></label>
    <button id="saveFbr" class="btn purple full">✅ SAVE FBR FULL BILL RETURN</button>
  </section>`;
}
function draftHTML(){
  const name=state.draft[0]?.customerName||"";
  return `<section class="card draft section-card">
    <div class="section-title"><span>🛍️ Active Invoice Draft<br><small class="muted">Customer: ${esc(name)}</small></span><span class="badge">${state.draft.length} Items</span></div>
    ${state.draft.map((x,i)=>`<div class="draft-item"><div class="draft-item-main"><div class="item-name">${esc(x.itemName)}</div><div class="small">Code: ${x.itemCode} | Qty: ${x.returnQty} (Bns: ${x.bonusQty}) | Rate: Rs. ${x.rate}${x.discountPercent>0?` (${x.discountPercent}% Disc → Net Rs. ${lineNet(x).toFixed(1)})`:""}</div><div class="small">Company: ${esc(x.companyName)} | City: ${esc(x.cityName)}</div>${x.returnType==="OLD"?`<div class="small">Batch: ${esc(x.batch)} | Exp: ${esc(x.expiry)}</div>`:""}</div><div><div class="money">${money(lineTotal(x))}</div><button class="btn danger" style="padding:4px 7px;margin-top:5px" data-remove-draft="${i}">✕</button></div></div>`).join("")}
    <div class="draft-total"><span>Draft Total Amount:</span><span class="money">${money(state.draft.reduce((a,x)=>a+lineTotal(x),0))}</span></div>
    <button id="saveInvoice" class="btn green full" style="margin-top:14px">✅ SAVE INVOICE FOR ${esc(name)}</button>
  </section>`;
}
function lineNet(x){return Number(x.rate||0)*(1-Number(x.discountPercent||0)/100)}
function tableHTML(){
  const q=clean(state.search);
  const match=x=>!q||[x.customerName,x.invoiceNumber,x.cityName,x.itemName,x.companyName,x.areaName].some(v=>clean(v).includes(q));
  const mf=state.fresh.filter(match), mo=state.old.filter(match), mb=state.fbr.filter(x=>!q||[x.invoiceNumber,x.customerName,x.cityName].some(v=>clean(v).includes(q)));
  const tabs=["ALL RETURNS","CUSTOMER-WISE","FRESH RETURNS","OLD RETURNS","FBR RETURNS"];
  return `<section class="summary-big"><div style="font-size:11px;opacity:.8;font-weight:800">TOTAL RETURN SUMMARY</div><div class="amount">${money(grand())}</div><div class="pills"><div class="pill fbr">FBR Total<b>${money(totalFbr())}</b></div><div class="pill fresh">Fresh Total<b>${money(totalFresh())}</b></div><div class="pill old">Old Total<b>${money(totalOld())}</b></div></div></section>
  <div class="stats"><div class="card stat"><div class="num" style="color:var(--teal)">${state.customers.length}</div><div class="label">Total Customers</div></div><div class="card stat"><div class="num" style="color:var(--green)">${state.items.length}</div><div class="label">Stock Items</div></div></div>
  <section class="card section-card"><input class="search" id="tableSearch" value="${esc(state.search)}" placeholder="Search Invoice, Customer, City, Item...">
    <div class="tabs">${tabs.map((x,i)=>`<button class="tab ${state.tableTab===i?"active":""}" data-tab="${i}">${x}</button>`).join("")}</div>
    ${tableTabContent(state.tableTab,mf,mo,mb,q)}
  </section>`;
}
function deleteButton(type,id){return `<button class="btn danger" style="padding:5px 8px" data-delete="${type}" data-id="${esc(id)}">Delete</button>`}
function tableTabContent(tab,mf,mo,mb,q){
  if(tab===1){
    const map=new Map();[...mf,...mo].forEach(x=>{const k=x.customerCode; if(!map.has(k))map.set(k,{...x,items:[],total:0});const g=map.get(k);g.items.push(x);g.total+=lineTotal(x)});
    const groups=[...map.values()].sort((a,b)=>b.total-a.total);
    return groups.length?groups.map(g=>`<div class="card row-card"><div class="row-head"><div><b>${esc(g.customerName)}</b><div class="small">${g.customerCode} | ${esc(g.cityName)} | ${esc(g.areaName)}</div></div><b class="money">${money(g.total)}</b></div><div class="small" style="margin-top:8px">${g.items.map(x=>`${esc(x.itemName)} × ${x.returnQty} — ${money(lineTotal(x))}`).join("<br>")}</div></div>`).join(""):`<div class="empty">No customer returns found.</div>`;
  }
  if(tab===2)return itemRows(mf,"fresh");
  if(tab===3)return itemRows(mo,"old");
  if(tab===4)return mb.length?mb.map(x=>`<div class="card row-card"><div class="row-head"><div><span class="badge fbr">FBR</span> <b>${esc(x.invoiceNumber)}</b><div class="small">${esc(x.customerName)} | ${esc(x.cityName)} | Code ${x.customerCode}</div></div><div><b class="money">${money(x.amount)}</b><br>${deleteButton("fbr",x.id)}</div></div></div>`).join(""):`<div class="empty">No FBR returns found.</div>`;
  const all=[...mf.map(x=>({...x,_type:"fresh"})),...mo.map(x=>({...x,_type:"old"}))].sort((a,b)=>(b.timestamp||0)-(a.timestamp||0));
  return `${mb.length?`<h3 style="color:var(--purple);font-size:13px">FBR Returns (${mb.length})</h3>${tableFbr(mb)}`:""}${all.length?`<h3 style="color:var(--teal);font-size:13px">Item Returns (${all.length} items)</h3>${itemRows(all.map(x=>x),null)}`:""}${!mb.length&&!all.length?`<div class="empty">No returns found.</div>`:""}`;
}
function tableFbr(list){return list.map(x=>`<div class="card row-card"><div class="row-head"><div><span class="badge fbr">FBR</span> <b>${esc(x.invoiceNumber)}</b><div class="small">${esc(x.customerName)} | ${esc(x.cityName)} | ${x.customerCode}</div></div><div><b class="money">${money(x.amount)}</b><br>${deleteButton("fbr",x.id)}</div></div></div>`).join("")}
function itemRows(list,forced){
  if(!list.length)return `<div class="empty">No returns found.</div>`;
  return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Type</th><th>Invoice</th><th>Customer</th><th>Item</th><th>Qty</th><th>Rate</th><th>Total</th><th>Details</th><th></th></tr></thead><tbody>${list.map(x=>`<tr><td><span class="badge ${forced||String(x.returnType||"FRESH").toLowerCase()}">${forced==="fresh"?"Fresh":forced==="old"?"Old":x.returnType==="OLD"?"Old":"Fresh"}</span></td><td>${esc(x.invoiceNumber)}</td><td>${esc(x.customerName)}<br><span class="small">${esc(x.cityName)}</span></td><td>${esc(x.itemName)}<br><span class="small">${x.itemCode} | ${esc(x.companyName)}</span></td><td>${x.returnQty}<br><span class="small">Bns ${x.bonusQty||0}</span></td><td>Rs. ${Number(x.rate||0).toFixed(2)}<br><span class="small">${x.discountPercent||0}% disc</span></td><td class="money">${money(lineTotal(x))}</td><td><span class="small">${x.returnType==="OLD"?`Batch ${esc(x.batch)} | Exp ${esc(x.expiry)}`:"Fresh return"}</span></td><td>${deleteButton("item",x.id)}</td></tr>`).join("")}</tbody></table></div>`;
}
function reportHTML(){
  const h=state.header;
  return `<section class="card report-card"><div class="section-title">📋 PDF & Report Export <span class="badge">NOOR DISTRIBUTORS</span></div>
  <b>Summ #: ${esc(h.summaryNumber||"Not Set")} | Del: ${esc(h.deliveryMan||"Not Set")}</b><div class="muted" style="font-size:12px;margin:4px 0 12px">Booker: ${esc(h.bookerName||"Not Set")} | Date: ${esc(h.date||datePK())}</div>
  <div class="report-line"><span>1. FBR Return Total:</span><b style="color:var(--purple)">${money(totalFbr())}</b></div>
  <div class="report-line"><span>2. Fresh Return Total:</span><b style="color:var(--green)">${money(totalFresh())}</b></div>
  <div class="report-line"><span>3. Old Return Total:</span><b style="color:var(--orange)">${money(totalOld())}</b></div>
  <div class="report-line grand-line"><span>ALL RETURN GRAND TOTAL:</span><span>${money(grand())}</span></div></section>
  <section class="card report-card"><div class="section-title">Export Options</div>
  <button id="exportPdf" class="btn primary full">📄 EXPORT PDF REPORT</button>
  <button id="sharePdf" class="btn full" style="margin-top:10px;background:#25D366;color:#fff">🟢 SHARE PDF VIA WHATSAPP</button></section>
  <section class="card report-card"><div class="section-title">☀️ Day Close</div><p class="muted" style="font-size:12px">Archive the current summary and clear current returns for the next day.</p><button id="closeDay" class="btn orange full">CLOSE DAY & ARCHIVE SUMMARY</button></section>
  <section class="card report-card"><div class="section-title">Archived Day Summaries (${state.archives.length})</div>${state.archives.length?state.archives.map(a=>`<div class="row-card" style="border-bottom:1px solid #eee"><b>${esc(a.summaryHeader?.summaryNumber||"No Summary")} — ${esc(a.dateString||"")}</b><div class="small">Grand Total: ${money(a.grandTotal||0)}</div></div>`).join(""):`<div class="empty">No archived summaries.</div>`}</section>`;
}
function adminHTML(){
  return `<section class="admin-banner"><div><h3>⚙️ Admin Panel: ${esc(state.currentUser.name)}</h3><p>Role: Administrator (${esc(state.currentUser.username)})</p></div><button id="logout" class="btn" style="background:#ffffff22;color:#fff">Logout</button></section>
  <section class="card admin-section"><div class="section-title">1. Customers CSV Upload (${state.customers.length} Customers)</div><p class="muted" style="font-size:11px">Format: CITY NAME, AREA NAME, CUSTOMER CODE, CUSTOMER NAME</p><div class="file-row"><button id="custTemplate" class="btn outline">⬇ Customer Template</button><label class="btn primary" style="text-align:center;cursor:pointer">☁ Upload Customers<input id="custFile" type="file" accept=".csv" hidden></label></div></section>
  <section class="card admin-section"><div class="section-title" style="color:var(--green)">2. Items CSV Upload (${state.items.length} Stock Items)</div><p class="muted" style="font-size:11px">Format: COMPANY NAME, ITEM CODE, ITEM NAME, ITEM RATE, ITEM BATCH</p><div class="file-row"><button id="itemTemplate" class="btn outline">⬇ Item Template</button><label class="btn green" style="text-align:center;cursor:pointer">☁ Upload Items<input id="itemFile" type="file" accept=".csv" hidden></label></div></section>
  <section class="card admin-section"><div class="section-title">Manual Rate & Batch Update for Any Item</div>
    <input id="adminItemSearch" list="adminItems" placeholder="Search item to update rate or batch..." value="${esc(state.editingItem?.name||"")}"><datalist id="adminItems">${itemOptions()}</datalist>
    ${state.editingItem?`<div class="locked"><b>${esc(state.editingItem.name)} — ${esc(state.editingItem.company)}</b>Code: ${state.editingItem.code}</div><div class="grid2"><label>Rate (PKR)<input id="editRate" value="${state.editingItem.rate}"></label><label>Batch #<input id="editBatch" value="${esc(state.editingItem.batch||"")}"></label></div><button id="saveItemEdit" class="btn primary full">Save Item Rate & Batch Update</button>`:""}
  </section>
  <section class="card admin-section"><div class="section-title">Booker & Delivery User Accounts (${state.users.length}) <button id="addUser" class="btn primary">＋ Add User</button></div>
    ${state.users.length?state.users.map(u=>`<div class="user-row"><div><span class="badge ${u.role==="ADMIN"?"fresh":""}">${esc(u.role)}</span> <b>${esc(u.name)}</b><div class="small">Username: ${esc(u.username)} | Password: ${esc(u.password)}</div></div><div><button class="btn outline" data-edit-user="${esc(u.id)}">Edit</button> <button class="btn danger" data-delete-user="${esc(u.id)}">Delete</button></div></div>`).join(""):`<div class="empty">No user accounts registered yet.</div>`}
  </section>`;
}
function loginRequiredAdminHTML(){return `<section class="card section-card empty">Admin login required to open this portal.</section>`}

function bindRoute(){
  document.querySelectorAll("[data-type]").forEach(b=>b.onclick=()=>{state.type=b.dataset.type;state.selectedItem=null;state.rate="";render()});
  document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{state.tableTab=Number(b.dataset.tab);render()});
  const ts=$("tableSearch"); if(ts)ts.oninput=e=>{state.search=e.target.value;render()};
  const cinput=$("custSearch"); if(cinput)cinput.onchange=()=>{const opt=[...$("customerList").options].find(o=>o.textContent===cinput.value);if(opt)selectCustomer(opt.value);render()};
  const finput=$("fbrCustSearch"); if(finput)finput.onchange=()=>{const opt=[...$("fbrCustomerList").options].find(o=>o.textContent===finput.value);if(opt)selectCustomer(opt.value);render()};
  const iinput=$("itemSearch"); if(iinput)iinput.onchange=()=>{const opt=[...$("itemList").options].find(o=>o.textContent===iinput.value);if(opt)selectItem(opt.value);render()};
  ["invoice","qty","bonus","rate","discount","batch","expiry","fbrInvoice","fbrAmount"].forEach(id=>{const el=$(id);if(el)el.oninput=e=>{const k={invoice:"invoice",qty:"qty",bonus:"bonus",rate:"rate",discount:"discount",batch:"batch",expiry:"expiry",fbrInvoice:"fbrInvoice",fbrAmount:"fbrAmount"}[id];state[k]=e.target.value}});
  const add=$("addDraft");if(add)add.onclick=addDraft;
  document.querySelectorAll("[data-remove-draft]").forEach(b=>b.onclick=()=>{state.draft.splice(Number(b.dataset.removeDraft),1);render()});
  const save=$("saveInvoice");if(save)save.onclick=saveInvoice;
  const sf=$("saveFbr");if(sf)sf.onclick=saveFbr;
  document.querySelectorAll("[data-delete]").forEach(b=>b.onclick=()=>deleteReturn(b.dataset.delete,b.dataset.id));
  const exp=$("exportPdf");if(exp)exp.onclick=exportReport;
  const share=$("sharePdf");if(share)share.onclick=shareReport;
  const close=$("closeDay");if(close)close.onclick=closeDay;
  const logout=$("logout");if(logout)logout.onclick=()=>{state.currentUser=null;localStorage.removeItem("noor_current_user");render()};
  const cf=$("custFile");if(cf)cf.onchange=e=>uploadCustomers(e.target.files[0]);
  const it=$("itemFile");if(it)it.onchange=e=>uploadItems(e.target.files[0]);
  const ct=$("custTemplate");if(ct)ct.onclick=()=>download("customer_template.csv","CITY NAME,AREA NAME,CUSTOMER CODE,CUSTOMER NAME\n");
  const itt=$("itemTemplate");if(itt)itt.onclick=()=>download("item_template.csv","COMPANY NAME,ITEM CODE,ITEM NAME,ITEM RATE,ITEM BATCH\n");
  const ais=$("adminItemSearch");if(ais)ais.onchange=()=>{const opt=[...$("adminItems").options].find(o=>o.textContent===ais.value);if(opt){state.editingItem=state.items.find(x=>String(x.id||"")===String(opt.value))||null;render()}};
  const sie=$("saveItemEdit");if(sie)sie.onclick=saveItemEdit;
  const au=$("addUser");if(au)au.onclick=()=>openUserDialog();
  document.querySelectorAll("[data-edit-user]").forEach(b=>b.onclick=()=>openUserDialog(state.users.find(u=>u.id===b.dataset.editUser)));
  document.querySelectorAll("[data-delete-user]").forEach(b=>b.onclick=async()=>{if(confirm("Delete this user?")){await deleteDoc(doc(db,"app_users",b.dataset.deleteUser));toast("User deleted.")}});
}
async function addDraft(){
  const inv=$("invoice")?.value.trim()||"", qty=Number($("qty")?.value||0), bonus=Number($("bonus")?.value||0), rate=Number($("rate")?.value||0), disc=Number($("discount")?.value||0);
  state.invoice=inv;state.qty=String(qty);state.bonus=String(bonus);state.rate=String(rate);state.discount=String(disc);
  if(!inv)return toast("Please enter Invoice Number!");if(!state.selectedCustomer)return toast("Please select a Customer!");if(!state.selectedItem)return toast("Please select an Item!");if(qty<=0)return toast("Return Quantity must be greater than 0!");
  const isFresh=state.type==="FRESH";
  if(state.type==="OLD"){state.batch=$("batch")?.value||"";state.expiry=$("expiry")?.value||""}
  const x=state.selectedItem,c=state.selectedCustomer;
  const entry={id:uid(),invoiceNumber:inv,cityName:c.city,customerCode:c.code,customerName:c.name,areaName:c.area,companyName:x.company,itemCode:x.code,itemName:x.name,returnQty:qty,bonusQty:bonus,rate,discountPercent:disc,batch:isFresh?"N/A":(state.batch||"N/A"),expiry:isFresh?"N/A":(state.expiry||"N/A"),returnType:state.type,timestamp:Date.now()};
  state.draft.unshift(entry);state.selectedItem=null;state.rate=isFresh&&x.rate?String(x.rate):"";state.bonus="0";state.qty="1";state.discount="0";state.batch="";state.expiry="";render();toast("Item added to Customer Return Draft!");
}
async function saveInvoice(){
  if(!state.draft.length)return toast("No items in current draft to save!");
  const batch=writeBatch(db);state.draft.forEach(x=>batch.set(doc(db,state.type==="FRESH"?"returns_fresh":"returns_old",x.id),x));await batch.commit();
  const n=state.draft[0].customerName;state.draft=[];state.selectedCustomer=null;state.selectedItem=null;state.invoice="";render();toast(`Invoice for ${n} Saved!`);
}
async function saveFbr(){
  const inv=$("fbrInvoice")?.value.trim()||"", amt=Number($("fbrAmount")?.value||0);
  if(!inv)return toast("Please enter FBR Invoice Number!");if(!state.selectedCustomer)return toast("Please select a Customer for FBR Return!");if(amt<=0)return toast("Please enter valid FBR Amount!");
  const c=state.selectedCustomer,x={id:uid(),invoiceNumber:inv,customerCode:c.code,customerName:c.name,cityName:c.city,areaName:c.area,amount:amt,timestamp:Date.now()};
  await setDoc(doc(db,"returns_fbr",x.id),x);state.fbrInvoice="";state.fbrAmount="";state.selectedCustomer=null;render();toast(`FBR Return for ${c.name} Saved!`);
}
async function deleteReturn(type,id){
  if(!confirm("Delete this return?"))return;
  await deleteDoc(doc(db,type==="fbr"?"returns_fbr":type==="fresh"?"returns_fresh":"returns_old",id));toast("Return item deleted!");
}
async function saveItemEdit(){
  const x=state.editingItem;if(!x)return;
  const updated={...x,rate:Number($("editRate")?.value||x.rate),batch:$("editBatch")?.value.trim()||""};delete updated.id;
  await setDoc(doc(db,"items_master",x.id),updated);state.editingItem=null;toast("Item rate & batch updated.");
}
async function closeDay(){
  if(!confirm("Close day and archive current returns?"))return;
  const archive={id:uid(),summaryHeader:state.header,dateString:new Date().toLocaleString("en-GB"),freshReturns:state.fresh,oldReturns:state.old,fbrReturns:state.fbr,grandTotal:grand(),createdAt:Date.now()};
  await setDoc(doc(db,"day_summaries",archive.id),archive);
  const batch=writeBatch(db);state.fresh.forEach(x=>batch.delete(doc(db,"returns_fresh",x.id)));state.old.forEach(x=>batch.delete(doc(db,"returns_old",x.id)));state.fbr.forEach(x=>batch.delete(doc(db,"returns_fbr",x.id)));await batch.commit();
  const h={summaryNumber:"",deliveryMan:"",bookerName:"",date:"",isSet:false};await setDoc(doc(db,"system_config","master_config"),{summaryHeader:h,lastCsvUpdateTimestamp:Date.now()});
  state.header=h;render();toast("Day Closed Successfully! Summary details un-set.");
}
function parseCSV(text){
  const rows=[];let row=[],cell="",q=false;
  for(let i=0;i<text.length;i++){const ch=text[i],nx=text[i+1];if(ch==='"'&&q&&nx==='"'){cell+='"';i++;continue}if(ch==='"'){q=!q;continue}if(ch===','&&!q){row.push(cell);cell="";continue}if((ch==='\n'||ch==='\r')&&!q){if(ch==='\r'&&nx==='\n')i++;row.push(cell);if(row.some(v=>v.trim()))rows.push(row);row=[];cell="";continue}cell+=ch}if(cell||row.length){row.push(cell);if(row.some(v=>v.trim()))rows.push(row)}return rows}
async function uploadCustomers(file){
  if(!file)return;const rows=parseCSV(await file.text());const start=/CITY NAME/i.test(rows[0]?.[0]||"")?1:0;const batch=writeBatch(db);let n=0;
  for(let i=start;i<rows.length;i++){const [city,area,code,name]=rows[i].map(x=>x.trim());if(!name)continue;const id=`${Number(code)||0}_${name.replaceAll("/","_")}`;batch.set(doc(db,"customers_master",id),{city,area,code:Number(code)||0,name});n++;if(n%450===0){await batch.commit()}}
  if(n%450)await batch.commit();await setDoc(doc(db,"system_config","master_config"),{lastCsvUpdateTimestamp:Date.now()},{merge:true});toast(`${n} customers uploaded & synced.`);
}
async function uploadItems(file){
  if(!file)return;const rows=parseCSV(await file.text());const start=/COMPANY NAME/i.test(rows[0]?.[0]||"")?1:0;let batch=writeBatch(db),n=0,bc=0;
  for(let i=start;i<rows.length;i++){const [company,code,name,rate,batchNo]=rows[i].map(x=>x.trim());if(!name)continue;const id=`${Number(code)||0}_${name.replaceAll("/","_")}`;batch.set(doc(db,"items_master",id),{company,code:Number(code)||0,name,rate:Number(rate)||0,batch:batchNo||""});n++;bc++;if(bc===450){await batch.commit();batch=writeBatch(db);bc=0}}
  if(bc)await batch.commit();await setDoc(doc(db,"system_config","master_config"),{lastCsvUpdateTimestamp:Date.now()},{merge:true});toast(`${n} items uploaded & synced.`);
}
function download(name,text){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:"text/csv"}));a.download=name;a.click();URL.revokeObjectURL(a.href)}
function reportText(){return `NOOR DISTRIBUTORS JHANG\nRETURN STOCK REPORT\nSummary #: ${state.header.summaryNumber||"Not Set"}\nDelivery Man: ${state.header.deliveryMan||"Not Set"}\nBooker: ${state.header.bookerName||"Not Set"}\nDate: ${state.header.date||datePK()}\n\nFBR Return Total: ${money(totalFbr())}\nFresh Return Total: ${money(totalFresh())}\nOld Return Total: ${money(totalOld())}\nGRAND TOTAL: ${money(grand())}\n\nFRESH RETURNS\n${state.fresh.map(x=>`${x.invoiceNumber} | ${x.customerName} | ${x.itemName} | Qty ${x.returnQty} | ${money(lineTotal(x))}`).join("\n")}\n\nOLD RETURNS\n${state.old.map(x=>`${x.invoiceNumber} | ${x.customerName} | ${x.itemName} | Qty ${x.returnQty} | ${money(lineTotal(x))}`).join("\n")}\n\nFBR RETURNS\n${state.fbr.map(x=>`${x.invoiceNumber} | ${x.customerName} | ${money(x.amount)}`).join("\n")}`;}
function exportReport(){download("NOOR_RETURN_REPORT.txt",reportText());toast("Report exported.")}
async function shareReport(){const text=reportText();if(navigator.share){try{await navigator.share({title:"NOOR Return Report",text})}catch(e){}}else window.open("https://wa.me/?text="+encodeURIComponent(text),"_blank")}
function openUserDialog(user=null){
  $("editUserId").value=user?.id||"";$("userDialogTitle").textContent=user?"Edit User Account":"Create New User Account";
  $("userName").value=user?.name||"";$("userUsername").value=user?.username||"";$("userPassword").value=user?.password||"";$("userRole").value=user?.role==="BOOKER"?"BOOKER":"DELIVERY";$("userDialog").showModal();
}
$("userForm").addEventListener("submit",async e=>{
  e.preventDefault();const action=e.submitter?.value;if(action!=="save"){ $("userDialog").close();return}
  const id=$("editUserId").value||uid(), u={name:$("userName").value.trim(),username:$("userUsername").value.trim(),password:$("userPassword").value.trim(),role:$("userRole").value,isActive:true,createdAt:Date.now()};
  if(!u.name||!u.username||!u.password)return toast("Please fill all user fields.");
  await setDoc(doc(db,"app_users",id),u);$("userDialog").close();toast("User account saved.");
});
$("summaryBanner").onclick=()=>{
  $("summaryNumber").value=state.header.summaryNumber||"";
  const dels=state.users.filter(u=>u.role==="DELIVERY"&&u.isActive).map(u=>u.name), books=state.users.filter(u=>u.role==="BOOKER"&&u.isActive).map(u=>u.name);
  $("deliveryMan").innerHTML=(dels.length?dels:["Muhammad Ali","Zahid Mahmood"]).map(x=>`<option>${esc(x)}</option>`).join("");
  $("bookerName").innerHTML=(books.length?books:["Zahid Mahmood","Muhammad Ali"]).map(x=>`<option>${esc(x)}</option>`).join("");
  $("deliveryMan").value=state.header.deliveryMan||$("deliveryMan").value;$("bookerName").value=state.header.bookerName||$("bookerName").value;$("summaryDialog").showModal();
};
$("summaryForm").addEventListener("submit",async e=>{
  e.preventDefault();if(e.submitter?.value!=="save"){ $("summaryDialog").close();return}
  const h={summaryNumber:$("summaryNumber").value.trim(),deliveryMan:$("deliveryMan").value,bookerName:$("bookerName").value,date:datePK(),isSet:true};
  if(!h.summaryNumber||!h.deliveryMan||!h.bookerName)return toast("Summary Number, Delivery Man and Booker Name are required!");
  await setDoc(doc(db,"system_config","master_config"),{summaryHeader:h,lastCsvUpdateTimestamp:Date.now()},{merge:true});state.header=h;$("summaryDialog").close();toast("Summary Header details updated!");
});
$("loginForm").addEventListener("submit",e=>{
  e.preventDefault();const u=$("loginUser").value.trim(),p=$("loginPass").value.trim();
  const found=(u.toLowerCase()==="admin"&&p==="admin123")?{id:"admin_default",name:"Administrator",username:"admin",password:"admin123",role:"ADMIN",isActive:true}:state.users.find(x=>String(x.username||"").toLowerCase()===u.toLowerCase()&&x.password===p&&x.isActive);
  if(!found)return toast("Invalid username or password!");
  state.currentUser=found;localStorage.setItem("noor_current_user",JSON.stringify(found));render();
});
document.querySelectorAll(".nav-item").forEach(b=>b.onclick=()=>{state.route=b.dataset.route;render()});
subscribeAll();loadFallback();render();
