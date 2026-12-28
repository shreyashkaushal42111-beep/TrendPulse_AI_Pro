"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {build,parse,ranked}=require("./static/studio/viewer-rankings.js");
const countries=new Map([["IN","India"],["GB","United Kingdom"]]);
const read=text=>parse(text,countries);

test("Ranking depends on viewer country, independent of channel location and world totals",()=>{
    const data=build(read([
        "Country code,Video ID,Video title,Content type,Views",
        "IN,abcdefghijk,A,VIDEO_ON_DEMAND,15",
        "India,abcdefghijk,A,Videos,10",
        "IN,abcdefghij2,B,Videos,20",
        "GB,abcdefghij2,B,Videos,999999",
        "GB,abcdefghijk,A,Videos,3",
        "IN,abcdefghij3,C,SHORTS,300",
        "IN,abcdefghij4,D,Shorts,400",
        "GB,abcdefghij4,D,Shorts,45",
        "GB,abcdefghij3,C,Shorts,46",
        "Worldwide,abcdefghijk,A,Videos,12345678",
        "Total,,,,20000"
    ].join("\n")));
    const titles=(code,type)=>ranked(data,code,type).map(r=>[r.title,r.views]);
    assert.deepEqual(titles("IN","Videos"),[["A",25],["B",20]]);
    assert.deepEqual(titles("GB","Videos"),[["B",999999],["A",3]]);
    assert.deepEqual(titles("IN","Shorts"),[["D",400],["C",300]]);
    assert.deepEqual(titles("GB","Shorts"),[["C",46],["D",45]]);
    assert.deepEqual(titles("US","Videos"),[]);
});

test("An English Studio export requires explicit filters and stays in that country",()=>{
    const data=read('\uFEFFContent,Video title,Views\nTotal,,9999\nabcdefghijk,"Hello, India","1,234"');
    assert.throws(()=>build(data,"","Videos"),/country/);
    assert.throws(()=>build(data,"IN",""),/filter/);
    const result=build(data,"IN","Shorts");
    assert.equal(ranked(result,"IN","Shorts")[0].views,1234);
    assert.equal(ranked(result,"IN","Videos").length,0);
    assert.equal(ranked(result,"GB","Shorts").length,0);
});

test("Excluded or rounded data stays missing, exact zero and tied positions are preserved",()=>{
    const data=read("Geography;Title;Content type;Views\nIndia;A;Shorts;10\nIN;C;Shorts;10\nIN;B;Shorts;0\nIN;D;Shorts;—\nIN;X;Shorts;1K\nIN;Y;Live;7\n;Z;Videos;1");
    assert.equal(data.skipped,4);
    assert.deepEqual(ranked(build(data),"IN","Shorts").map(r=>r.rank),[1,1,3]);
    assert.throws(()=>read("Country,Title,Views\n,Title,34"),/usable/);
    assert.throws(()=>read("Title,worldwide_views\nA,345"),/Content/);
    assert.throws(()=>read("Country,Views\nIN,1234"),/Content/);
    assert.throws(()=>build(read("Country,Title,Views\nIndia,AB,4\nIN,AB,67"),"","Videos"),/unique/);
});
