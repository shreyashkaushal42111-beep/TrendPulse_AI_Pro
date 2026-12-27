"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {message, show, markRequired} = require("./static/studio/field-errors.js");

const input = (overrides = {}) => ({
    tagName:"INPUT", type:"text", name:"question", required:true,
    value:"", minLength:2, validity:{}, validationMessage:"", willValidate:true,
    dataset:{}, ...overrides
});

test("missing fields and trimmed questions get English hints, optional fields stay clear", () => {
    assert.equal(message(input({value:"    "})), "Enter a question.");
    assert.equal(message(input({value:" X "})), "Enter at least 2 characters.");
    assert.equal(message(input({value:"Hi"})), "");
    assert.equal(message(input({value:"0", minLength:0})), "");
    assert.equal(message(input({required:false})), "");
    assert.equal(message(input({willValidate:false})), "");
    assert.equal(message(input({dataset:{missing:"Enter a channel."}})), "Enter a channel.");
    assert.equal(message(input({type:"password", name:"password2"})), "Confirm your password.");
});

test("only affected fields are marked, existing descriptions survive corrections", () => {
    const previous=global.document;
    global.document={createElement:()=>({setAttribute(){},remove(){this.removed=true;}})};
    try {
        let focused;
        function box() {
            const attrs = new Map([["aria-describedby","help"]]);
            return {
                after(note){this.note=note;},
                setAttribute:(k,v)=>attrs.set(k,v), getAttribute:k=>attrs.get(k),
                removeAttribute:k=>attrs.delete(k), focus(){focused=this;}
            };
        }
        const a=box(), b=box(), form={elements:[a,b]};
        assert.equal(show(form,new Map([[b,"Second"],[a,"First"]]),true), false);
        assert.equal(focused,a);
        assert.equal(a.getAttribute("aria-invalid"),"true");
        assert.equal(a.getAttribute("aria-describedby"),"help "+a.note.id);
        assert.notEqual(a.note.id,b.note.id);
        const second=b.note;
        show(form,new Map([[b,"Correct views"]]));
        assert.equal(a.getAttribute("aria-invalid"),undefined);
        assert.equal(a.getAttribute("aria-describedby"),"help");
        assert.ok(a.note.removed);
        assert.equal(b.note,second);
        assert.equal(b.note.textContent,"Correct views");
        assert.equal(show(form,new Map()),true);
        assert.ok(b.note.removed);
    } finally {
        if (previous===undefined) delete global.document;
        else global.document=previous;
    }
});

test("the same star can switch between required, optional and conditional fields", () => {
    const mark={classList:{contains:name=>name==="required-mark"}};
    const field={previousElementSibling:mark,setAttribute(key,value){this[key]=value;}};
    markRequired(field,true);
    assert.equal(mark.hidden,false);
    assert.equal(field["aria-required"],"true");
    markRequired(field,false);
    assert.equal(mark.hidden,true);
    assert.equal(field["aria-required"],"false");
    markRequired(field,false,true);
    assert.equal(mark.hidden,false);
    assert.equal(field["aria-required"],"false");
});
