"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {videoId,watch}=require("./static/studio/video-links.js");
const {importCSV,csv}=require("./static/studio/creator-data.js");
const {rank}=require("./static/studio/country-picker.js");

test("watch actions use a canonical link and reject unrelated or ambiguous URLs",()=>{
    const id="ABC-123_456";
    for (const value of [id,"https://www.youtube.com/watch?v="+id+"&t=90",
                         "https://youtu.be/"+id, "https://youtube.com/shorts/"+id]) {
        assert.equal(videoId(value),id);
        assert.equal(watch({url:value}),"https://www.youtube.com/watch?v="+id);
    }
    for (const value of ["https://youtube.com.example.org/watch?v="+id,"data:alert",
                         "https://youtube.com/watch?v="+id+"&v=01234567890","/videos/139/","not-a-video!"])
        assert.equal(watch({url:value}),"");
});

test("Studio links use the ID or URL column and never guess from the title",()=>{
    for (const [header,entry] of [["Content","01234567890"],["Video ID","01234567890"],
            ["Video URL","https://www.youtube.com/shorts/01234567890"]]) {
        const result=importCSV(header+",Video title,Views\n"+entry+",First,300");
        assert.equal(watch(result.rows[0]),"https://www.youtube.com/watch?v=01234567890");
        assert.equal(watch(importCSV(csv(result.rows,["views"])).rows[0]),watch(result.rows[0]));
    }
    const result=importCSV("Video title,Views\n01234567890,50");
    assert.equal(watch(result.rows[0]),"");
    assert.equal(watch(importCSV("Content,Video ID,Video title,Views\n01234567890,ABC-123_456,A,5").rows[0]),"");
});

test("country suggestions handle partial names, common spellings, codes and accents",()=>{
    const regions=[["IN","India"],["US","United States"],["GB","United Kingdom"],["CH","Switzerland"],
        ["TR","Turkey"],["IS","Iceland"],["CI","Côte d’Ivoire"],["ID","Indonesia"]].map(([code,name])=>({code,name}));
    for (const [query,code] of [["India","IN"],["UsA","US"],["u.k.","GB"],["switz","CH"],
        ["Türkiye","TR"],["cote d'iv","CI"],["bharat","IN"],["Indai","IN"],["Indon","ID"]])
        assert.equal(rank(regions,query)[0]?.code,code);
    assert.deepEqual(rank(regions,"zzzzz"),[]);
});
