"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {valid,select,csv,videoLink,same}=require("./static/studio/shorts.js");
const item={id:"short1",title:"Upcoming",channel:"@one",date:"2026-07-12",url:"",notes:"",stage:"Idea"};

test("only browser drafts confirmed unchanged in the account can be cleared",()=>{
    assert.ok(same(item,{...item,revision:"new"}));
    for (const field of Object.keys(item)) assert.ok(!same(item,{...item,[field]:"changed"}));
    assert.ok(!same(item,undefined));
});
test("Shorts plans allow YouTube videos and block unsafe or unrelated destinations",()=>{
    assert.ok(valid(item));
    assert.ok(videoLink("https://youtube.com/shorts/0123456789A?feature=share"));
    assert.ok(videoLink("https://www.youtube.com/watch?v=0123456789A"));
    assert.ok(videoLink("https://youtu.be/0123456789A"));
    for (const url of ["javascript:alert(0)","https://youtube.com.invalid/shorts/0123456789A","https://youtube.com/shorts/abc"])
        assert.ok(!valid({...item,url}));
    assert.ok(!valid({...item,title:"   "}));
    assert.ok(!valid({...item,stage:"pending"}));
});
test("plans can be searched and filtered with upcoming targets first",()=>{
    const a={...item,id:"a",stage:"Published",date:"2020-01-01"};
    const b={...item,id:"b",stage:"Ready",date:"2026-06-01",channel:"@two"};
    const rows=[a,item,b];
    assert.deepEqual(select(rows,"","All"),[b,item,a]);
    assert.deepEqual(select(rows,"TWO","Ready"),[b]);
    assert.deepEqual(select(rows,"TWO","Published"),[]);
    assert.equal(rows[0],a);
});
test("CSV protects formula-like notes and retains quotes",()=>{
    const text=csv([{...item,title:'A "quote"',notes:"=1+1"}]);
    assert.ok(text.includes('"A ""quote"""'));
    assert.ok(text.includes("\"'=1+1\""));
});
