'use strict';
// Called by VERIFY_ORDER_CNC.py with a disposable directory and its approved fixture.
// The generated programs are for digital validation of the named posts only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const design=require('./carvewright_core.js'),fonts=require('./carve_fonts.js');
const cam=require('./carvewright_cam.js'),posts=require('./carvewright_posts.js');
async function run(dir){
  const packet=fs.readFileSync(path.join(dir,'editable-design.json'),'utf8');
  const imported=await design.readPacket(packet,fonts);
  const setup=cam.defaults(imported);
  const job=cam.build(imported,fonts,setup);
  fs.writeFileSync(path.join(dir,'expected.json'),JSON.stringify(job.moves));
  const profiles=posts.profiles.map(profile=>{
    const posted=posts.exportProgram(job,{id:profile.id,spindleMode:'manual'});
    assert.equal(posted.validation.pass,true);
    const filename=profile.id+'.'+posted.extension;
    fs.writeFileSync(path.join(dir,filename),posted.text);
    return {id:profile.id,filename,units:profile.units,controller:profile.controller};
  });
  console.log(JSON.stringify({profiles,depthMm:setup.cut.depthMm,clearanceMm:setup.cut.clearanceMm,
    operation:setup.operation,toolpathToleranceMm:setup.cut.toleranceMm}));
}
run(process.argv[2]).catch(error=>{console.error(error);process.exitCode=1;});
