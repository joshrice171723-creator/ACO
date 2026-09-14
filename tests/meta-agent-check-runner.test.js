import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';

test('the Meta Clinic check runner dispatches repository scripts and npm safely on Windows',{skip:process.platform!=='win32'},()=>{
 const workspace=mkdtempSync(join(tmpdir(),'astra-meta-runner-'));mkdirSync(join(workspace,'bin'));
 writeFileSync(join(workspace,'bin','ruby-check'),'#!/usr/bin/env ruby\nputs "repository-script-passed"\n');
 mkdirSync(join(workspace,'apps','api','bin'),{recursive:true});writeFileSync(join(workspace,'apps','api','bin','postgres'),'#!/usr/bin/env ruby\nabort "persistent wrapper must be bypassed"\n');writeFileSync(join(workspace,'apps','api','bin','rails'),'#!/usr/bin/env ruby\nputs ENV.fetch("RAILS_ENV")\n');
 writeFileSync(join(workspace,'bin','agent-check'),`#!/usr/bin/env python3
import json
import subprocess
from pathlib import Path
root = Path(__file__).resolve().parent.parent
ruby = subprocess.run(["bin/ruby-check"], cwd=root, capture_output=True, text=True, check=True)
npm = subprocess.run(["npm", "--version"], cwd=root, capture_output=True, text=True, check=True)
rails = subprocess.run(["bin/postgres", "exec", "env", "RAILS_ENV=test", "bin/rails"], cwd=root / "apps" / "api", capture_output=True, text=True, check=True)
print(json.dumps({"ruby": ruby.stdout.strip(), "npm": npm.stdout.strip(), "rails": rails.stdout.strip()}))
`);
 const runner=resolve('scripts/run-meta-agent-check.py'),raw=execFileSync('python',['-B',runner,workspace],{encoding:'utf8',windowsHide:true}),result=JSON.parse(raw);
 assert.equal(result.ruby,'repository-script-passed');assert.match(result.npm,/^\d+\.\d+\.\d+/);assert.equal(result.rails,'test');
});
