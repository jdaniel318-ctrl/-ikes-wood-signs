#!/usr/bin/env node
'use strict';
// Built-in Node only. Evidence goes OUTSIDE the release; no network or production writes.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(process.argv[2]||__dirname),out=path.resolve(process.argv[3]||path.join(root,'../release-check-evidence'));
if(out===root||out.startsWith(root+path.sep))throw new Error('Evidence folder must be outside the release.');fs.mkdirSync(out,{recursive:true});
const jobs=[['VERIFY_SOUNDINGS.cjs',[]],['VERIFY_TALLY_INVOICES.cjs',[]],['VERIFY_ENTRY_LIFECYCLE.cjs', [root]],['VERIFY_CLIPPER_PAYMENTS.cjs', [root]],['VERIFY_PRISM.cjs',[]],['VERIFY_BACKBEAT.cjs',[]],['VERIFY_ENCORE.cjs',[]],['VERIFY_FULL_HOUSE.cjs',[]],['VERIFY_PAYMASTER.cjs',[]],['VERIFY_FLYWHEEL.cjs',[]],['VERIFY_MINTFALL.cjs',[]],['VERIFY_HIGHROLLER.cjs',[]],['VERIFY_GOLDGLASS.cjs',[]],['VERIFY_CROSSREEL.cjs',[]],['VERIFY_LINEWATCH.cjs',[]],['VERIFY_REELSHIFT.cjs',[]],['VERIFY_DOUBLETAKE.cjs',[]],['VERIFY_FLOODLIGHT.cjs',[]],['VERIFY_NIGHT_SIGNAL.cjs',[]],['VERIFY_HARBORVEIL.cjs',[]],['VERIFY_CHIMEWAKE.cjs',[]],['VERIFY_GANGWAY.cjs',[]],['VERIFY_BROADSIDE.cjs',[]],['VERIFY_LETTERPRESS.cjs',[]],['VERIFY_CHARTROOM.cjs',[]],['VERIFY_FIRSTLIGHT_BAY.cjs',[]],['VERIFY_MARQUEE.cjs',[]],['VERIFY_VALLEY_NOTES.cjs',[root]],['VERIFY_KEEPHAVEN_CORE.cjs',[]],['VERIFY_KEEPHAVEN_UI.cjs',[]],['VERIFY_HELMWARD_NAVIGATION.cjs',[]],['VERIFY_HELMWARD_ASYNC.cjs',[]],['VERIFY_HELMWARD_RECOVERY.cjs',[]],['VERIFY_HARBORLIGHT_SCOPE.cjs',[]],['VERIFY_HARBORLIGHT_ENGINE.cjs',[]],['VERIFY_FAIRWATER_PASTE.cjs',[root]],['VERIFY_ROSEWOOD_CORE.cjs',[]],['VERIFY_SIGHTLINE_CORE.cjs',[]],['VERIFY_SIGHTLINE_ARTWORK.cjs',[]],['VERIFY_SIGHTLINE_IDS.cjs',[]],['VERIFY_HOLDFAST_CORE.cjs',[]],['VERIFY_HOMEPORT_ENTRY.cjs',[root]],['VERIFY_FLEETBOUND_PROGRAMS.cjs',[root]],['VERIFY_HARBOR_ROUTES.cjs',[root]],['VERIFY_HARBOR_ASYNC.cjs',[root]],['VERIFY_HARBOR_STORAGE.cjs',[root]],['VERIFY_RELEASE_IDENTITY.cjs',[root]],['VERIFY_FAIRLEAD_LOADER.cjs',[root]],['VERIFY_FAIRLEAD_STARTUP.cjs',[root]],['VERIFY_CLEARDECK_ACCOUNT.cjs',[root]],['VERIFY_RELEASE_CONTRACT.cjs',[root]],['VERIFY_CLEARDECK_PREFLIGHT.cjs',[root]],['VERIFY_IRONHAVEN_CORE.cjs',[root]],['VERIFY_FLEETCARE_READINESS.cjs',[root,path.join(out,'readiness')]],['VERIFY_FLEETCARE_NAVIGATION.cjs',[root,path.join(out,'navigation')]],['VERIFY_FLEETCRAFT_CORE.cjs',[]],['VERIFY_LETTERCRAFT_FONTS.cjs',[]],['VERIFY_QUARTERMASTER_CORE.cjs',['--pure']],['VERIFY_STORMWAKE_CORE.cjs',[root]]];
jobs.unshift(['VERIFY_SPINNAKER_REGATTA.cjs',[]],['VERIFY_SIGNALMAN_CORE.cjs',[]],['VERIFY_STREETWISE.cjs',[]],['VERIFY_FREEBOARD_FLOW.cjs',[]],['VERIFY_FREEBOARD_CUSTOMER.cjs',[]],['VERIFY_FREEBOARD_BOARD.cjs',[]],['VERIFY_FREEBOARD_ENTRY.cjs',[]],['VERIFY_LONGWATCH_IDLE.cjs',[]],['VERIFY_GLASSWAKE.cjs',[]],['VERIFY_TRUEBOUND_CORE.cjs',[]],['VERIFY_TRUEBOUND_UI.cjs',[]]);
jobs.unshift(['VERIFY_TOPSIDE_OWNER.cjs',[]],['VERIFY_LIVERY_OWNER.cjs',[]],['VERIFY_PILOTAGE_DAILY_WORK.cjs',[]]);
jobs.unshift(['VERIFY_PILOTHOUSE_STATION.cjs',[]],['VERIFY_PILOTHOUSE_ADMIRAL.cjs',[]],['VERIFY_PILOTHOUSE_DOCUMENTS.cjs',[]]);
jobs.unshift(['VERIFY_TREASURY.cjs',[]],['VERIFY_RATEBOOK.cjs',[]],['VERIFY_FIRST_BERTH.cjs',[]],['VERIFY_BERTHLIGHT.cjs',[]],['VERIFY_PORTSTEP.cjs',[]],['VERIFY_CHANGE_OF_WATCH.cjs',[]],['VERIFY_FLEETGUARD.cjs',[]]);
jobs.unshift(['VERIFY_FLEET_HARBOR.cjs',[]],['VERIFY_OWNER_INVITATIONS.cjs',[]],['VERIFY_OWNER_ROSTER.cjs',[]],['VERIFY_COUNTERCRAFT_PRIVACY.cjs',[]]);
jobs.unshift(['VERIFY_IKE_SIGN_PREVIEW.cjs',[]],['VERIFY_SIGHTLINE_BOARD.cjs',[]]);
jobs.unshift(['VERIFY_LANTERN_SAIL.cjs',[]]);
jobs.unshift(['VERIFY_WIDE_WAKE.cjs',[]]);
jobs.unshift(['VERIFY_CANOPY_GOLD.cjs',[]],['VERIFY_VINE_MOMENTUM.cjs',[]],['VERIFY_BONUS_PASSAGE.cjs',[]]);
jobs.unshift(['VERIFY_NIGHT_WATCH.cjs',[]],['VERIFY_PICKUP_BOUNDARY.cjs',[]]);
jobs.unshift(['VERIFY_BOARD_GUARD.cjs',[]]);
let failed=0;const results=[];
for(const [name,args]of jobs){const r=spawnSync(process.execPath,[path.join(root,name),...args],{cwd:root,encoding:'utf8',timeout:120000});fs.writeFileSync(path.join(out,name+'.log'),(r.stdout||'')+(r.stderr||''));const pass=r.status===0;failed+=!pass;results.push({name,pass,exit_code:r.status,error:r.error?.message||null});console.log(pass?'PASS':'FAIL',name);}
const py=process.env.PYTHON||'python3';
for(const name of ['TEST_FLEET_TOUCH.py','CHECK_ENTRY_BUDGET.py','TEST_RELEASE_PIPELINE.py','TEST_RELEASE_IDENTITY.py','TEST_SIGHTLINE_NATIVE.py','TEST_STREETWISE_KIT.py']){
 const pr=spawnSync(py,['-B',path.join(root,name)],{cwd:root,encoding:'utf8',timeout:120000,env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
 fs.writeFileSync(path.join(out,name+'.log'),(pr.stdout||'')+(pr.stderr||''));
 const pp=pr.status===0;failed+=!pp;results.push({name,pass:pp,exit_code:pr.status,error:pr.error?.message||null});console.log(pp?'PASS':'FAIL',name);
}
fs.writeFileSync(path.join(out,'suite-results.json'),JSON.stringify({scope:'listed offline suites; not live Safari, Auth, email or machining certification',results},null,2)+'\n');process.exitCode=failed?1:0;
