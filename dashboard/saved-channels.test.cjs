"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {entry, read} = require("./static/studio/saved-channels.js");
const id = "UC" + "a".repeat(22);
const creator = {name:"News", rows:[{views:123}], publicChannel:{
    url:"https://www.youtube.com/channel/" + id, handle:"@news", subscribers:321
}};

test("only explicitly supported identifiers survive, never reports or earnings", () => {
    assert.deepEqual(entry("public", creator), {name:"News", mode:"public", ref:id, handle:"@news"});
    assert.deepEqual(entry("archive", {name:"News", rows:creator.rows}), {mode:"archive", ref:"News", name:"News"});
    for (const flag of ["daily","manual","studio"]) {
        assert.equal(entry("public", {...creator, [flag]:true}), null);
        assert.equal(entry("archive", {name:"Private.csv", [flag]:true}), null);
    }
    assert.equal(entry("csv", {name:"report.csv"}), null);
    assert.equal(entry("archive", creator), null);
});

test("saved channels tolerate corrupt storage, duplicate names and bad links", () => {
    const one = entry("public", creator);
    const two = {...one, ref:"UC" + "b".repeat(22)};
    const three = entry("archive", {name:creator.name});
    const dirty = [null, {}, one, one, {...two, private:"secret"}, three,
        {...three, ref:"wrong"}, {...one, ref:"javascript:alert(1)"}, {...one, mode:"studio"}];
    assert.deepEqual(read(JSON.stringify(dirty)), [one,two,three]);
    assert.deepEqual(read("broken"), []);
    assert.deepEqual(read("{}"), []);
    assert.deepEqual(read(null), []);
    assert.equal(entry("public", {name:"Channel", publicChannel:{url:"https://other.invalid/channel/" + id}}), null);
    assert.equal(read(JSON.stringify(Array.from({length:27}, (_,i) => entry("archive",{name:String(i)})))).length, 20);
});
