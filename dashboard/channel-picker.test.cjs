const test=require("node:test");
const assert=require("node:assert/strict");
const {directList,match,facts}=require("./static/studio/channel-picker.js");

test("Multi-word names stay together and always require an explicit selection",()=>{
    for (const name of ["PAJI IS LIVE","Google for Dev","संगीत चैनल","Tech", "Android dev",
            "Two words, another phrase","UC is a band"]) {
        assert.equal(directList(name),null);
        assert.equal(directList(name,true),null);
    }
    assert.deepEqual(directList("  "),[]);
});

test("Direct handles, channel URLs, IDs and pasted lists still work",()=>{
    for(const ref of ["@संगीत","@paji_live","https://www.youtube.com/@cool","youtube.com/@creator/videos","UC"+"x".repeat(22)])
        assert.deepEqual(directList(" "+ref+" "),[ref]);
    assert.deepEqual(directList("@one @two, @three",true),["@one","@two","@three"]);
    assert.deepEqual(directList("one,two",true),["one","two"]);
    assert.equal(directList("@one @two"),null);
});

test("Recorded suggestions support spacing, punctuation, partial names and small typos",()=>{
    const name="PAJI IS LIVE";
    assert.equal(match(name,"PAJI is Live"),4);
    assert.equal(match(name,"paji-is"),3);
    assert.equal(match(name,"IS li"),2);
    for (const q of ["pajji","pajis","pajiislie","pajx","pajiislvie"]) assert.equal(match(name,q),1,q);
    assert.equal(match(name,"news"),0);
    assert.equal(match("संगीत चैनल","संगीत"),3);
    assert.equal(match(name,""),0);
});

test("Only public identity details appear, preserving zero and missing counts",()=>{
    assert.equal(facts({videos:0,subscribers:null,country:"IN",created:"2018-02-12"}),"0 videos · IN · Joined 2018");
    assert.equal(facts({}),"");
    assert.match(facts({subscribers:2000}),/2,000 subscribers/);
});
