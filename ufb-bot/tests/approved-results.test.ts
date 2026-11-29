import {describe,it,expect} from 'vitest';
import {approvedSourceUrl,fetchLeagueSeason,validateSeason} from '../src/site-league';
const sample=(match:unknown[]=[1,'H','A',2,0])=>({key:'s2-6v6',syncedAt:'2026-11-29T16:00:00Z',teams:{H:['Home'],A:['Away']},standings:[['H',1,1,0,0,2,0,2,3],['A',1,0,0,1,0,2,-2,0]],weeks:[{week:1,date:'Matchnight',matches:[match]}]});
describe('shared approved results',()=>{
 it('routes known current sources through the approved feed and preserves archive/custom sources',()=>{
  expect(approvedSourceUrl('https://www.uncfutbolleague.com/pickems-app/seasons/s2-6v6.json')).toBe('https://www.uncfutbolleague.com/api/league/approved?competition=s2-6v6');
  expect(approvedSourceUrl('https://uncfutbolleague.com/pickems-app/season-data-10v10-s2.json')).toBe('https://uncfutbolleague.com/api/league/approved?competition=s2-10v10');
  expect(approvedSourceUrl('https://www.uncfutbolleague.com/pickems-app/seasons/s1-internationals.json')).toContain('competition=s1-internationals');
  const archive='https://www.uncfutbolleague.com/pickems-app/season-data.json';expect(approvedSourceUrl(archive)).toBe(archive);
  expect(()=>approvedSourceUrl('https://evil.test/season.json')).toThrow();
 });
 it('accepts existing five-field and current seven-field fixtures, including zero and unplayed scores',()=>{
  for(const match of [[1,'H','A',0,0],[1,'H','A',2,0,1795968000,2],[1,'H','A',null,null,1795968000,2]])expect(()=>validateSeason(sample(match) as never)).not.toThrow();
  for(const match of [[1,'H','A',null,0],[1,'H','H',0,0],[1,'H','missing',0,0],[1,'H','A',-1,0]])expect(()=>validateSeason(sample(match) as never)).toThrow();
 });
 it('fetches the approved source and rejects outages or the wrong competition without fabricating results',async()=>{
  const source={name:'Six',url:'https://www.uncfutbolleague.com/pickems-app/seasons/s2-6v6.json'};let requested='';
  const result=await fetchLeagueSeason(source,(async url=>{requested=String(url);return Response.json(sample([1,'H','A',2,0,1795968000,2]));}) as typeof fetch);expect(requested).toContain('/api/league/approved?competition=s2-6v6');expect(result.weeks[0].matches[0][3]).toBe(2);
  await expect(fetchLeagueSeason(source,(async()=>Response.json({...sample(),key:'s2-10v10'})) as typeof fetch)).rejects.toThrow(/different competition/);
  await expect(fetchLeagueSeason(source,(async()=>new Response('Unavailable',{status:503})) as typeof fetch)).rejects.toThrow(/503/);
 });
});
