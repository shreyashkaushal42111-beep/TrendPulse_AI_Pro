"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const library=require("./static/studio/channel-library.js");
const {filter,measure,answer}=require("./static/studio/channel-data.js");
const {snapshot}=require("./static/studio/channel-insights.js");
const {risingTopics}=require("./static/studio/pulse.js");

test("Rising words compare title share across unequal lists and respect current filters",()=>{
    const counts=new Map([["trains",4],["weekend",9],["food",2],["tiny",1]]);
    const history=[{size:10,counts:{trains:1,weekend:5}},{size:20,counts:{trains:4,weekend:9,food:3,tiny:1,other:6}}];
    const picks=risingTopics(history,counts);
    assert.deepEqual(picks.map(x=>x.key),["food","trains"]);
    assert.equal(picks[1].gain,10);
    assert.deepEqual(risingTopics([],counts),[]);
    assert.deepEqual(risingTopics(history.slice(1),counts),[]);
});

test("Demo produces useful comparisons without a lookup and supports real chart filters",()=>{
    const sample=library.demo();
    const {groups}=filter(sample);
    assert.deepEqual(groups.map(c=>c.rows.length),[12,12,12]);
    assert.equal(measure(groups[0].rows,"views").amount,60050);
    const report=snapshot(groups,{mode:"demo",source:"Demo",metric:"views"});
    assert.equal(report.canExport,true);
    assert.equal(report.metrics.find(m=>m.key==="views").leaders[0].c.name,"Weekend Routes");
    assert.equal(report.metrics.find(m=>m.key==="rate").leaders[0].c.name,"Street Plate");
    const ask=()=>answer({mode:"demo",channels:groups,metric:"views"},"Which channel has the highest average views?");
    assert.ok(ask().text.startsWith("Weekend Routes has the highest average views (60,050)."));
    groups[1].rows=groups[0].rows;
    assert.match(ask().text,/Weekend Routes and Street Plate tie for the highest average views/);
    groups[2].rows=[];
    assert.doesNotMatch(ask().text,/has the highest|tie for the highest/);
    assert.ok(filter(sample,{query:"Jaipur"}).groups.every(c=>c.rows.length===1));
    assert.equal(library.group("demo",sample),null);
});

test("Saved groups keep only channel references and never retain CSV rows or chat",()=>{
    const rows=[{title:"private title",views:8}];
    const list=["Lake","River"].map((name,index)=>({name,rows,chat:"private question",
        publicChannel:{url:"https://www.youtube.com/channel/UC"+String(index).repeat(22)}}));
    assert.equal(library.group("csv",list),null);
    assert.equal(library.group("archive",list.slice(0,1)),null);
    for(const mode of ["public","archive"]){
        const g=library.group(mode,list);
        assert.ok(g);
        const json=JSON.stringify([g]);
        assert.ok(!json.includes("private"));
        assert.ok(library.same(g,library.read(json)[0]));
        assert.ok(!library.same(g,library.group(mode,list.slice().reverse())));
    }
    assert.deepEqual(library.read("broken"),[]);
    assert.deepEqual(library.read('[{"mode":"csv","members":[]}]'),[]);
    assert.equal(library.group("public",[list[0],list[0]]),null);
    list[0].publicChannel.url="https://not-youtube.invalid/";
    assert.equal(library.group("public",list),null);
});
