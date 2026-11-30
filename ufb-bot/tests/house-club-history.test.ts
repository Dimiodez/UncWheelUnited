// @ts-expect-error Node types are supplied by the test runtime, not the Worker build.
import {readFileSync} from 'node:fs';
// @ts-expect-error Node types are supplied by the test runtime, not the Worker build.
import {DatabaseSync} from 'node:sqlite';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {centralMonth,mountainsArchive,sandyBumsArchive,syncMountains,syncSandyBums,syncHouseClub,houseClubFeed} from '../src/house-club-history';
import type {ClubMatch} from '../src/match-watchers';
import type {Env} from '../src/types';

function testDatabase(){
 const writeCounts={house:0};
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(readFileSync(new URL('../migrations/0028_sandy_bums_history.sql',(import.meta as unknown as {url:string}).url),'utf8'));
 sqlite.exec(readFileSync(new URL('../migrations/0030_mountains_history.sql',(import.meta as unknown as {url:string}).url),'utf8'));
 sqlite.exec(readFileSync(new URL('../migrations/0031_house_match_details.sql',(import.meta as unknown as {url:string}).url),'utf8'));
 const prepare=(sql:string)=>({
  bind(...values:unknown[]){
   const statement=sqlite.prepare(sql);
   return {
    run:async()=>{const changes=Number(statement.run(...values as []).changes);if(/^INSERT INTO house_club_(?:matches|players|appearances|match_details)\b/.test(sql))writeCounts.house+=changes;return {meta:{changes}};},
    all:async()=>({results:statement.all(...values as [])}),
    first:async()=>statement.get(...values as [])??null,
   };
  },
 });
 return {prepare,writeCounts,batch:async(statements:Array<{run:()=>Promise<unknown>}>)=>{for(const statement of statements)await statement.run();}} as unknown as D1Database;
}

const houseWrites=(db:D1Database)=>(db as unknown as {writeCounts:{house:number}}).writeCounts.house;

const match=(id:string,playedAt:number,players:Array<{id:string;name:string;goals:number;assists:number;rating:string}>,clubId='43521'):ClubMatch=>({
 id,playedAt,clubs:[
  {id:clubId,name:clubId==='96510'?'FC Mountains':'FC Sandy Bums',score:2,players:players.map(player=>({id:player.id,name:player.name,human:true,stats:['MID',player.rating,String(player.goals),'2',String(player.assists),'—','—','—','—','—','—','0','—','0']}))},
  {id:'999',name:'Opponents',score:1,players:[]},
 ],
});

describe('FC Sandy Bums historical archive',()=>{
 it('allows a manual check before the scheduled interval, with a shared two-minute cooldown',async()=>{
  const env={DB:testDatabase()} as Env,now=Date.parse('2026-10-03T01:00:00Z');
  let calls=0;
  const feed=async()=>{calls++;return [match('manual',now,[{id:'odez',name:'Odez',goals:1,assists:2,rating:'8.0'}])];};
  await syncSandyBums(env,now,feed);
  expect(await syncHouseClub(env,'43521','FC Sandy Bums',now+60000,feed,true)).toMatchObject({skipped:true});
  expect(await syncHouseClub(env,'43521','FC Sandy Bums',now+121000,feed,true)).toMatchObject({skipped:false});
  expect(await syncHouseClub(env,'43521','FC Sandy Bums',now+122000,feed,true)).toMatchObject({skipped:true});
  expect(await syncMountains(env,now+122000,feed)).toMatchObject({skipped:false});
  expect(calls).toBe(3);
  expect(await syncSandyBums(env,now+300000,feed)).toMatchObject({skipped:true});
 });
 it('loads older matches directly and falls back to saved appearances without inventing stats',async()=>{
  const env={DB:testDatabase()} as Env;
  const now=Date.parse('2026-10-03T01:00:00Z');
  const games=Array.from({length:7},(_,index)=>match(`older-${index}`,now-index*60000,[{id:'odez',name:'Odez',goals:1,assists:2,rating:'8.0'}]));
  await syncSandyBums(env,now,async()=>games);
  const selected=await (await sandyBumsArchive(env,'all','older-6')).json() as {matches:Array<{match_id:string;details:ClubMatch}>};
  expect(selected.matches).toHaveLength(1);
  expect(selected.matches[0].match_id).toBe('older-6');
  expect(selected.matches[0].details.clubs[0].players[0].stats[3]).toBe('2');
  await env.DB.prepare('DELETE FROM house_club_match_details WHERE club_id=? AND match_id=?').bind('43521','older-6').run();
  const fallback=await (await sandyBumsArchive(env,'all','older-6')).json() as {matches:Array<{details:ClubMatch&{partial:boolean}}>};
  expect(fallback.matches[0].details.partial).toBe(true);
  expect(fallback.matches[0].details.clubs[0].players[0].stats.slice(1,5)).toEqual(['8.0','1','—','2']);
  expect((await mountainsArchive(env,'all','older-6')).status).toBe(200);
  const other=await (await mountainsArchive(env,'all','older-6')).json() as {matches:unknown[]};
  expect(other.matches).toHaveLength(0);
 });
 it('retains full sheets for both teams, including MotM and disconnected rows',async()=>{
  const env={DB:testDatabase()} as Env;
  const now=Date.parse('2026-10-03T01:00:00Z');
  const game=match('detail',now,[{id:'odez',name:'Odez',goals:1,assists:2,rating:'3.0'}]);
  game.clubs[0].players[0].motm=true;
  game.clubs[0].players[0].stats[9]='20 / 25 (80%)';
  game.clubs[1].players=[{id:'other',name:'Opponent',human:true,stats:['GK','8.0','0','0','0','—','—','—','—','5 / 10 (50%)','0 / 0 (0%)','—','—','4']}];
  await syncSandyBums(env,now,async()=>[game]);
  const data=await (await sandyBumsArchive(env,'all')).json() as {matches:Array<{details:ClubMatch}>};
  expect(data.matches[0].details.clubs).toHaveLength(2);
  expect(data.matches[0].details.clubs[0].players[0]).toMatchObject({motm:true,stats:game.clubs[0].players[0].stats});
  expect(data.matches[0].details.clubs[1].players[0].stats[13]).toBe('4');
 });
 it('assigns late UTC games to the Central-time month',()=>{
  expect(centralMonth(Date.parse('2026-10-01T02:00:00Z'))).toBe('2026-09');
  expect(centralMonth(Date.parse('2026-10-01T06:00:00Z'))).toBe('2026-10');
 });

 it('keeps departed players, deduplicates rechecks, and calculates each month from match rows',async()=>{
  const DB=testDatabase();
  const env={DB} as Env;
  const september=match('match-1',Date.parse('2026-09-30T22:00:00Z'),[{id:'odez',name:'Odez',goals:1,assists:2,rating:'8.0'}]);
  const october=match('match-2',Date.parse('2026-10-02T22:00:00Z'),[{id:'another',name:'Other Player',goals:2,assists:0,rating:'9.0'}]);
  const feed=async()=>[september,october];
  expect(await syncSandyBums(env,Date.parse('2026-10-02T23:00:00Z'),feed)).toMatchObject({matches:2});
  expect(await syncSandyBums(env,Date.parse('2026-10-02T23:01:00Z'),feed)).toMatchObject({skipped:true});
  expect(await syncSandyBums(env,Date.parse('2026-10-02T23:31:00Z'),feed)).toMatchObject({matches:2});
  const octoberData=await (await sandyBumsArchive(env,'2026-10')).json() as {matches:unknown[];players:Array<{latest_name:string;appearances:number;goals:number;average_rating:number|null}>};
  expect(octoberData.matches).toHaveLength(1);
  expect(octoberData.players).toHaveLength(2);
  expect(octoberData.players.find(player=>player.latest_name==='Odez')).toMatchObject({appearances:0,goals:0,average_rating:null});
  const all=await (await sandyBumsArchive(env,'all')).json() as {matches:unknown[];players:Array<{latest_name:string;appearances:number;goals:number;assists:number;average_rating:number}>};
  expect(all.matches).toHaveLength(2);
  expect(all.players.find(player=>player.latest_name==='Odez')).toMatchObject({appearances:1,goals:1,assists:2,average_rating:8});
 });

 it('counts a disconnected player but excludes a 3.0 rating from the average',async()=>{
  const DB=testDatabase();
  const env={DB} as Env;
  const now=Date.parse('2026-10-03T01:00:00Z');
  const played=match('disconnect',now,[{id:'odez',name:'Odez',goals:0,assists:1,rating:'3.0'}]);
  await syncSandyBums(env,now,async()=>[played]);
  const data=await (await sandyBumsArchive(env,'2026-10')).json() as {players:Array<{appearances:number;goals:number;assists:number;average_rating:number|null}>};
  expect(data.players[0]).toMatchObject({appearances:1,goals:0,assists:1,average_rating:null});
 });

 it('archives FC Mountains separately without changing Sandy Bums totals',async()=>{
  const DB=testDatabase();
  const env={DB} as Env;
  const now=Date.parse('2026-10-03T01:00:00Z');
  await syncSandyBums(env,now,async()=>[match('sandy',now,[{id:'odez',name:'Odez',goals:1,assists:0,rating:'8.0'}])]);
  await syncMountains(env,now,async()=>[match('mountain',now,[{id:'climber',name:'Climber',goals:2,assists:1,rating:'9.0'}],'96510')]);
  const sandy=await (await sandyBumsArchive(env,'all')).json() as {clubId:string;matches:unknown[];players:Array<{latest_name:string}>};
  const mountains=await (await mountainsArchive(env,'all')).json() as {clubId:string;matches:unknown[];players:Array<{latest_name:string;goals:number}>};
  expect(sandy).toMatchObject({clubId:'43521'});
  expect(sandy.matches).toHaveLength(1);
  expect(sandy.players.map(player=>player.latest_name)).toEqual(['Odez']);
  expect(mountains).toMatchObject({clubId:'96510'});
  expect(mountains.matches).toHaveLength(1);
  expect(mountains.players).toMatchObject([{latest_name:'Climber',goals:2}]);
 });
});

afterEach(()=>vi.unstubAllGlobals());
const relayMatch=(id:string,timestamp:number,clubId='43521')=>({
 matchId:id,timestamp,clubs:{[clubId]:{clubName:'House club',score:2},'999':{clubName:'Opponents',score:1}},
 players:{[clubId]:{one:{playername:'One',rating:'8.0',goals:'2',assists:'1',position:'midfielder'}}}
});
describe('house-team regular competition feeds',()=>{
 it('includes playoffs and league games, deduplicates match IDs, sorts newest first, and never requests friendlies',async()=>{
  const requests:URL[]=[];
  vi.stubGlobal('fetch',async(input:RequestInfo|URL)=>{
   const url=new URL(String(input));requests.push(url);
   return Response.json(url.searchParams.get('type')==='leagueMatch'?
    [relayMatch('league',100),relayMatch('shared',200)]:
    [relayMatch('playoff',300),relayMatch('shared',200)]);
  });
  const env={EA_MATCHES_ENABLED:'true',EA_API_BASE_URL:'https://relay.test/api'} as Env;
  const games=await houseClubFeed(env)({id:0,name:'FC Sandy Bums',manager_discord_id:'',ea_club_id:'43521',ea_platform:'common-gen5',ea_crest_url:null});
  expect(games.map(g=>g.id)).toEqual(['playoff','shared','league']);
  expect(requests.map(u=>u.searchParams.get('type')).sort()).toEqual(['leagueMatch','playoffMatch']);
  expect(requests.every(u=>u.pathname==='/api/clubs/43521/matches'&&u.searchParams.get('platform')==='common-gen5')).toBe(true);
  expect(games[0].clubs.find(c=>c.id==='43521')?.players[0].stats.slice(1,5)).toEqual(['8.0','2','0','1']);
 });
 it('captures both house clubs on a five-minute interval and keeps repeat appearances unique',async()=>{
  const env={DB:testDatabase(),EA_MATCHES_ENABLED:'true',EA_API_BASE_URL:'https://relay.test/api'} as Env;
  const now=Date.parse('2026-11-27T17:00:00Z');let calls=0;
  vi.stubGlobal('fetch',async(input:RequestInfo|URL)=>{
   calls++;const url=new URL(String(input)),clubId=url.pathname.split('/')[3],type=url.searchParams.get('type')!;
   return Response.json([relayMatch(clubId+'-'+type,Math.floor(now/1000),clubId)]);
  });
  expect(await syncSandyBums(env,now)).toMatchObject({matches:2});
  expect(await syncMountains(env,now)).toMatchObject({matches:2});
  expect(await syncSandyBums(env,now+299999)).toMatchObject({skipped:true});
  expect(await syncSandyBums(env,now+300000)).toMatchObject({matches:2});
  expect(calls).toBe(6);
  const sandy=await(await sandyBumsArchive(env,'2026-11')).json() as {matches:unknown[];players:Array<{appearances:number}>};
  const mountains=await(await mountainsArchive(env,'2026-11')).json() as {matches:unknown[];players:Array<{appearances:number}>};
  expect(sandy.matches).toHaveLength(2);expect(sandy.players[0].appearances).toBe(2);
  expect(mountains.matches).toHaveLength(2);expect(mountains.players[0].appearances).toBe(2);
 });
 it('does not mark a partial league-only check successful when the playoff feed fails',async()=>{
  const env={DB:testDatabase(),EA_MATCHES_ENABLED:'true',EA_API_BASE_URL:'https://relay.test/api'} as Env;
  const now=Date.parse('2026-11-27T17:00:00Z');
  await syncSandyBums(env,now,async()=>[match('saved',now,[{id:'one',name:'One',goals:2,assists:1,rating:'8.0'}])]);
  vi.stubGlobal('fetch',async(input:RequestInfo|URL)=>new URL(String(input)).searchParams.get('type')==='playoffMatch'?
   new Response('',{status:503}):Response.json([relayMatch('new-league',Math.floor(now/1000))]));
  await expect(syncSandyBums(env,now+300000)).rejects.toThrow(/playoffMatch.*503/);
  const data=await(await sandyBumsArchive(env,'2026-11')).json() as {matches:Array<{match_id:string}>;syncDelayed:boolean;lastSyncedAt:number};
  expect(data.matches.map(m=>m.match_id)).toEqual(['saved']);expect(data.syncDelayed).toBe(true);expect(data.lastSyncedAt).toBe(now);
 });
});

describe('house archive write budget',()=>{
 it.each(['43521','96510'])('writes no unchanged match, appearance, player or details rows for club %s',async clubId=>{
  const DB=testDatabase(),env={DB} as Env,now=Date.parse('2026-11-29T20:00:00Z');
  const saved=match('stable',now,[{id:'one',name:'One',goals:2,assists:1,rating:'8.0'},{id:'two',name:'Two',goals:0,assists:0,rating:'3.0'}],clubId);
  const feed=async()=>[saved];
  await syncHouseClub(env,clubId,'House club',now,feed);expect(houseWrites(DB)).toBe(6);
  const written=houseWrites(DB);
  await syncHouseClub(env,clubId,'House club',now+300000,feed);
  await syncHouseClub(env,clubId,'House club',now+600000,feed);
  expect(houseWrites(DB)).toBe(written);
  const data=await(await (clubId==='43521'?sandyBumsArchive:mountainsArchive)(env,'all')).json() as {matches:unknown[];players:Array<{appearances:number}>;lastSyncedAt:number};
  expect(data.matches).toHaveLength(1);expect(data.players.map(p=>p.appearances)).toEqual([1,1]);expect(data.lastSyncedAt).toBe(now+600000);
 });
 it('still accepts corrected scores, names, goals, assists and null-to-valid ratings, then skips repeats',async()=>{
  const DB=testDatabase(),env={DB} as Env,now=Date.parse('2026-11-29T20:00:00Z');
  const saved=match('correction',now,[{id:'one',name:'Old name',goals:1,assists:0,rating:'3.0'}]);
  await syncSandyBums(env,now,async()=>[saved]);
  const corrected=match('correction',now,[{id:'one',name:'New name',goals:3,assists:2,rating:'9.0'}]);corrected.clubs[0].score=3;corrected.clubs[1].name='Corrected opponent';
  await syncSandyBums(env,now+300000,async()=>[corrected]);
  const data=await(await sandyBumsArchive(env,'all')).json() as {matches:Array<{goals_for:number;opponent_name:string}>;players:Array<{latest_name:string;goals:number;assists:number;average_rating:number}>};
  expect(data.matches[0]).toMatchObject({goals_for:3,opponent_name:'Corrected opponent'});expect(data.players[0]).toMatchObject({latest_name:'New name',goals:3,assists:2,average_rating:9});
  const written=houseWrites(DB);await syncSandyBums(env,now+600000,async()=>[corrected]);expect(houseWrites(DB)).toBe(written);
  const disconnected=match('correction',now,[{id:'one',name:'New name',goals:3,assists:2,rating:'3.0'}]);disconnected.clubs[0].score=3;disconnected.clubs[1].name='Corrected opponent';
  await syncSandyBums(env,now+900000,async()=>[disconnected]);
  const invalid=await(await sandyBumsArchive(env,'all')).json() as {players:Array<{average_rating:number|null}>};expect(invalid.players[0].average_rating).toBe(null);
 });
 it('backfills older appearances without reverting the newest player name',async()=>{
  const DB=testDatabase(),env={DB} as Env,now=Date.parse('2026-11-29T20:00:00Z');
  const newer=match('newer',now,[{id:'one',name:'Current name',goals:1,assists:0,rating:'8.0'}]);
  const older=match('older',now-86400000,[{id:'one',name:'Old name',goals:2,assists:1,rating:'7.0'}]);
  await syncSandyBums(env,now,async()=>[newer]);await syncSandyBums(env,now+300000,async()=>[older,newer]);
  const data=await(await sandyBumsArchive(env,'all')).json() as {players:Array<{latest_name:string;appearances:number;goals:number}>};expect(data.players[0]).toMatchObject({latest_name:'Current name',appearances:2,goals:3});
  const written=houseWrites(DB);await syncSandyBums(env,now+600000,async()=>[older,newer]);expect(houseWrites(DB)).toBe(written);
 });
});
