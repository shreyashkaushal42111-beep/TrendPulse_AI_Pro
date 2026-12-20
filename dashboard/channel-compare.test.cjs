"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {filter,measure,answer,tips,resolve,limit}=require("./static/studio/channel-data.js");
const sources=["Alpha","Beta","Gamma","Delta","Echo"].map((name,i)=>({
    name,publicChannel:{handle:"@"+name,url:"https://www.youtube.com/channel/"+i,subscribers:i===2?null:(i+1)*1000,
        views:7000+i*800,videos:100+i,created:"2015-01-01"},
    rows:Array.from({length:8},(_,j)=>({title:name+" "+(j%2===0?"food":"travel")+" "+j,date:"2026-06-"+String(j+10+i).padStart(2,"0"),
        views:(i+1)*(j+1)*100,likes:j*2,comments:j===0?null:j+1,history:[]}))
}));
function make(groups=sources,options={}) {
    const view=filter(groups,options);
    return {mode:"public",channels:view.groups,metric:"views",latest:view.latest};
}
const ctx=make(),ask=(question,prev=null,c=ctx)=>answer(c,question,prev);
const points=(r,i=0)=>r.charts[i].points.map(p=>p.amount);

test("same time boundary, newest N after filtering and no implicit missing values",()=>{
    const view=filter(sources,{query:"Food",days:7,size:2});
    assert.equal(view.start,"2026-06-15");
    assert.equal(view.latest,"2026-06-21");
    assert.deepEqual(view.groups.map(c=>c.rows.length),[1,2,2,2,2]);
    assert.equal(view.groups[1].rows[1].date,view.start);
    assert.equal(view.groups[4].rows[0].date,"2026-06-20");
    assert.equal(view.groups[4].matched,3);
    assert.equal(sources[0].rows[0].date,"2026-06-10");
    assert.deepEqual(measure([], "views"),{count:0,amount:null});
    assert.deepEqual(measure([{views:0},{views:null},{views:600}], "views"),{count:2,amount:300});
    assert.deepEqual(measure([{views:0},{views:null},{views:600}], "views","median"),{count:2,amount:300});
    assert.deepEqual(measure([{views:100,likes:1,comments:0},{views:0,likes:10,comments:10}], "rate"),{count:1,amount:1});
});

test("two to five channels keep profile totals independent from recent-upload charts",()=>{
    for(let n=2;n<=limit;n++){
        const c=make(sources.slice(0,n));
        assert.deepEqual(points(ask("Compare average views",null,c)),[450,900,1350,1800,2250].slice(0,n));
        assert.equal(ask("Show views by date",null,c).charts.length,n);
        assert.deepEqual(points(ask("Compare latest videos",null,c)),[800]);
    }
    assert.deepEqual(points(ask("Compare subscribers")),[1000,2000,4000,5000]);
    assert.match(ask("Compare subscribers").text,/Gamma · unavailable/);
    assert.deepEqual(points(ask("Total channel views")),[7000,7800,8600,9400,10200]);
    assert.deepEqual(points(ask("How many public videos?")),[100,101,102,103,104]);
    assert.deepEqual(points(ask("Total views on last 2 uploads")),[1500,3000,4500,6000,7500]);
    assert.match(ask("Subscriber difference for A vs B").text,/Difference · 1,000/);
});

test("subset selection works with handles, display names, letter aliases and follow-ups",()=>{
    for(const q of ["Compare Alpha and Beta by average views","@Alpha vs @BETA by views","A vs B by views",
        "compare average views of A & B","views for A and B","Average views for channel A and channel B"]){
        const res=ask(q);
        assert.deepEqual(points(res),[450,900],q);
        assert.deepEqual(points(ask("What about comments?",res)),[5,5]);
    }
    const last=ask("Compare average views for @Alpha vs @Beta for last 3 videos");
    assert.deepEqual(points(last),[700,1400]);
    assert.deepEqual(points(ask("And likes?",last)),[12,12]);
    const days=ask("Compare average views for A vs B in last 7 days");
    assert.deepEqual(points(days),[700,1300]);
    assert.deepEqual(points(ask("And likes?",days)),[12,11]);
    assert.equal(ask("Compare @Alpha with @Other by views").error,true);
    assert.ok(resolve("Compare Alpha by views",[ctx.channels[0],{...ctx.channels[1],name:"Alpha"}]).error);
    assert.equal(ask("What about comments?",last,make()).error,true);
    assert.deepEqual(points(ask("Show a graph of average views")),[450,900,1350,1800,2250]);
});

test("Hindi and Hinglish questions produce scoped results in English",()=>{
    const two=make(sources.slice(0,2));
    for(const q of ["किस चैनल के सबसे ज्यादा सब्सक्राइबर हैं?", "sabse jyada subscribers kiske hain?","Who has more subscribers?"]){
        const result=ask(q,null,two);
        assert.deepEqual(points(result),[1000,2000]);
        assert.match(result.text,/Highest reported value · 2,000/);
    }
    assert.deepEqual(points(ask("औसत व्यूज दिखाओ",null,two)),[450,900]);
    assert.ok(ask("Which one earns more money?").error);
    assert.ok(ask("Which channel is growing faster?").error);
});

test("video follow-ups and missing data stay isolated per source",()=>{
    const first=ask("Top 3 by views per channel");
    assert.equal(first.charts.length,5);
    assert.deepEqual(points(first,1),[1600,1400,1200]);
    assert.deepEqual(points(ask("Compare their comments",first)),[7,7,7,7,7]);
    const none=make(sources,{query:"NeverPresent"});
    assert.equal(ask("Average likes",null,none).charts.length,0);
    assert.deepEqual(points(ask("Compare subscribers",null,none)),[1000,2000,4000,5000]);
    const file={...make(sources.slice(0,2).map(({name,rows})=>({name,rows}))),mode:"csv"};
    assert.equal(ask("Total channel views",null,file).error,true);
    assert.deepEqual(points(ask("Total views",null,file)),[3600,7200]);
    for(const category of ["explore","compare","research","plan"])
        for(const q of tips(ctx,category)){
            const r=ask(q);
            assert.ok(!r.error && r.charts.length>0,q);
            assert.doesNotMatch(r.text,/undefined|NaN|Infinity/);
        }
});
