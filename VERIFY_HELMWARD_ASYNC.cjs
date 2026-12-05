'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/app.js','utf8');
function fn(name){const start=source.search(new RegExp('  (?:async )?function '+name+'\\('));assert.ok(start>=0,name);return source.slice(start,source.indexOf('\n  }',start)+4);}
function harness(){
 const flags=new Set(['engine-mode','engine-dock-open']),classes={contains:n=>flags.has(n),add:n=>flags.add(n),remove:n=>flags.delete(n)};
 const elements={experienceTestDeckBody:{innerHTML:''},experienceTestTitle:{textContent:''},closeExperienceTestDeck:{textContent:'',focus(){}}};
 const deck={scrollTop:99,classList:{add(){ctx.hidden=true},remove(){ctx.hidden=false;ctx.shown++}},setAttribute(){}};
 const ctx={console,engineSessionUnlocked:true,experienceTestDeckRequest:0,experienceTestDeckOrigin:null,experienceTestDeckProjectId:null,fleetWorkstationProjectId:'ike',shown:0,document:{body:{classList:classes},getElementById:id=>id==='experienceTestDeck'?deck:elements[id]||null,activeElement:null},$:id=>elements[id],window:{scrollTo(){}},requestAnimationFrame:f=>f(),engineWorkspaceNavigationToken:()=>({}),engineWorkspaceNavigationCurrent:()=>ctx.engineSessionUnlocked,ensureExperienceTestDeck:()=>deck,setFleetWorkstationView:id=>{ctx.returned=id;return true},scheduleEngineWorkspaceFrame:(n,f)=>f(),escapeHtml:String};
 vm.createContext(ctx);
 vm.runInContext(source.slice(0,source.indexOf('\n(() => {')),ctx);
 for(const n of ['lockEngineSession','bindExperienceTestDeckBus','enterExperienceMode','bindMissionCriticalNavigation','showTestVesselBrand','openExperienceTestDeck','closeExperienceTestDeck','renderExperienceTestDeck'])vm.runInContext(fn(n),ctx);
 ctx.document.addEventListener=(type,fn)=>{ctx.click=fn};ctx.bindMissionCriticalNavigation();
 ctx.renderProduction=ctx.renderExperienceTestDeck;ctx.renderExperienceTestDeck=async p=>{ctx.rendered=p.id};
 return {ctx,elements,flags};
}
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
(async()=>{
 let h=harness(),pending=deferred();h.ctx.resolveProjectReference=()=>pending.promise;
 let work=h.ctx.openExperienceTestDeck('ike');h.ctx.engineSessionUnlocked=false;pending.resolve({project:{id:'ike',name:'Ike'}});assert.equal(await work,false);assert.equal(h.ctx.shown,0,'Logout during resolution cannot open Test Center');
 h=harness();pending=deferred();h.ctx.resolveProjectReference=()=>pending.promise;work=h.ctx.openExperienceTestDeck('ike');h.ctx.closeExperienceTestDeck();pending.resolve({project:{id:'ike',name:'Ike'}});assert.equal(await work,false);assert.equal(h.ctx.shown,0,'Back cancels a pending open');
 h=harness();pending=deferred();h.ctx.renderExperienceTestDeck=h.ctx.renderProduction;h.ctx.experienceTestSnapshot=()=>pending.promise;h.ctx.experienceTestDeckProjectId='ike';h.flags.add('experience-test-deck-open');work=h.ctx.renderExperienceTestDeck({id:'ike',name:'Ike'});h.ctx.closeExperienceTestDeck();pending.resolve({});await work;assert.equal(h.elements.experienceTestDeckBody.innerHTML,'','Closed deck receives no late snapshot');
 h=harness();const first=deferred(),second=deferred();h.ctx.resolveProjectReference=id=>id==='ike'?first.promise:second.promise;h.ctx.renderExperienceTestDeck=async p=>{h.ctx.rendered=p.id};work=h.ctx.openExperienceTestDeck('ike');const later=h.ctx.openExperienceTestDeck('legacy');second.resolve({project:{id:'legacy',name:'Legacy'}});assert.equal(await later,true);first.resolve({project:{id:'ike',name:'Ike'}});assert.equal(await work,false);assert.equal(h.ctx.rendered,'legacy');assert.equal(h.ctx.experienceTestDeckProjectId,'legacy');
 h.ctx.closeExperienceTestDeck();assert.equal(h.ctx.returned,'legacy','Return selects the deck vessel');
 h=harness();pending=deferred();h.ctx.resolveProjectReference=()=>pending.promise;work=h.ctx.openExperienceTestDeck('ike');const button={dataset:{clearDeckCommand:'projects-close'},matches:s=>s==='[data-clear-deck-command]'};h.ctx.click({target:{closest:()=>button},preventDefault(){},stopPropagation(){}});pending.resolve({project:{id:'ike',name:'Ike'}});assert.equal(await work,false,'Back to Engine cancels pending Test Center');assert.equal(h.ctx.shown,0);
 h=harness();h.ctx.experienceTestDeckProjectId='ike';h.ctx.fleetWorkstationProjectId='legacy';h.ctx.resolveProjectReference=async()=>({project:null});await assert.rejects(h.ctx.openExperienceTestDeck('missing'));h.ctx.closeExperienceTestDeck();assert.equal(h.ctx.returned,'legacy','Failed opening returns to its origin, not an older test vessel');
 h=harness();h.ctx.bindExperienceTestDeckBus();pending=deferred();h.ctx.experienceTestDeckProjectId='ike';h.ctx.resolveProjectReference=()=>pending.promise;h.ctx.openProjectEngineControl=async()=>{h.ctx.workspaceOpened=true};work=h.ctx.click({target:{closest:()=>({id:'experienceOpenShipwright',matches:()=>false})}});h.ctx.closeExperienceTestDeck();pending.resolve({project:{id:'ike',name:'Ike'}});await work;assert.ok(!h.ctx.workspaceOpened,'Back cancels delayed Shipwright action');
 h=harness();h.ctx.bindExperienceTestDeckBus();pending=deferred();h.ctx.experienceTestDeckProjectId='ike';h.ctx.resolveProjectReference=async()=>({project:{id:'ike',name:'Ike'}});h.ctx.ensureExperienceTestState=()=>({approvedAt:'previous'});h.ctx.persistProjectMutation=()=>pending.promise;h.ctx.logActivity=()=>{};h.ctx.renderProjectCommand=async()=>{};work=h.ctx.click({target:{closest:()=>({id:'approveExperienceBtn',matches:()=>false})}});await Promise.resolve();h.ctx.closeExperienceTestDeck();h.ctx.experienceTestDeckProjectId='legacy';h.ctx.rendered='legacy';pending.resolve();await work;assert.equal(h.ctx.rendered,'legacy','Old approval completion cannot repaint newer vessel');
 h=harness();pending=deferred();const p={id:'ike',name:'Ike'};Object.assign(h.ctx,{experienceTestDeckProjectId:'ike',experienceDeploymentFor:()=>null,projectById:()=>p,ensureExperienceTestState:()=>({}),experienceConfigurationSignature:()=>'',persistProjectMutation:()=>pending.promise,logActivity:()=>{},projectShellFor:()=>{throw Error('Canceled preview attempted customer launch')}});work=h.ctx.enterExperienceMode(p,'preview');h.ctx.closeExperienceTestDeck();pending.resolve();assert.equal(await work,false,'Back cancels preview after evidence persistence');
 h=harness();h.ctx.experienceTestDeckProjectId='legacy';h.flags.add('experience-test-deck-open');await h.ctx.renderProduction({id:'ike',name:'Ike'});assert.equal(h.ctx.experienceTestDeckProjectId,'legacy','Old renderer cannot claim a newer deck');
 h=harness();h.ctx.invalidateEngineWorkspaceNavigation=()=>{};h.ctx.clearHarborRescueMemory=()=>{};h.ctx.clearIntegrityDiagnostic=()=>{};h.ctx.hidden=false;h.flags.add('experience-test-deck-open');h.ctx.lockEngineSession();assert.equal(h.ctx.hidden,true,'Lock closes already-visible Test Center');assert.ok(!h.flags.has('experience-test-deck-open'));
 const pendingLogo=deferred();
 const mark={isConnected:true,replaceChildren(image){this.textContent=image.src}};
 const brandDeck={dataset:{},style:{setProperty(){}}};
 const brandContext={
   document:{getElementById:id=>id==='experienceTestMark'?mark:brandDeck},
   fleetStableCallsign:project=>project.code,
   fleetWorkstationBrand:project=>({theme:project.id}),
   projectBrandVisual:async project=>({logo:project.id+'-mark'}),
   Image:class {
     decode(){
       if(this.src==='ike-mark')return pendingLogo.promise;
       if(this.src==='unavailable-mark')return Promise.reject(new Error('Missing image'));
       return Promise.resolve();
     }
   }
 };
 vm.createContext(brandContext);
 vm.runInContext(fn('showTestVesselBrand'),brandContext);
 let selected='ike';
 const firstLogo=brandContext.showTestVesselBrand({id:'ike',code:'IKE'},()=>selected==='ike');
 await Promise.resolve();
 selected='becca';
 await brandContext.showTestVesselBrand({id:'becca',code:'BBS'},()=>selected==='becca');
 pendingLogo.resolve();
 await firstLogo;
 assert.equal(mark.textContent,'becca-mark','A late logo must stay with its originating vessel');
 assert.equal(brandDeck.dataset.testBrand,'becca');
 await brandContext.showTestVesselBrand({id:'unavailable',code:'HHL'},()=>true);
 assert.equal(mark.textContent,'HHL','An unavailable image leaves this vessel’s callsign');
 await brandContext.showTestVesselBrand(null,()=>true);
 assert.ok(mark.hidden);
 assert.equal(mark.textContent,'');
 console.log('PASS delayed resolution, logout, close cancellation, stale evidence and latest-vessel navigation');
})().catch(e=>{console.error(e);process.exitCode=1});
