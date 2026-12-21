"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {answer,similar}=require("./static/studio/ask-analysis.js");
const {classify}=require("./static/studio/ask-language.js");
const {paraphrase}=require("./static/studio/ask-model.js");
const {importCSV,selectRows}=require("./static/studio/creator-data.js");
const fixture=fs.readFileSync(path.join(__dirname,"static/studio/example-channel.csv"),"utf8");
const csv={...importCSV(fixture),name:"Sample",metric:"views"};
const {rows}=csv;
const pub={...csv,rows:rows.map(({title,date,views,likes,comments},i)=>({
    title,date,views,likes,comments,url:"https://www.youtube.com/watch?v="+i
})),publicChannel:{subscribers:40500,views:9000000,videos:200,url:"https://www.youtube.com/channel/example"}};
const overview={...csv,overview:true,rows:rows.map((r,i)=>({...r,channel_name:i<3?"Travel":"Food"}))};
const daily={...importCSV("Date,Views,Likes,Comments,Subscribers\n2026-05-01,100,3,0,-2\n2026-05-08,240,25,4,4\n2026-05-09,0,,0,0"),metric:"views",name:"Daily"};
const ask=(q,ctx=csv,last)=>answer(ctx,q,last);
const values=(result,idx=0)=>result.charts[idx].points.map(p=>p.amount);

test("natural questions and multilingual rankings return actual video counts",()=>{
    for (const q of ["Which video has the most views?", "sabse jyada views kis video par hai?",
        "सबसे ज़्यादा व्यूज किस वीडियो पर हैं?", "Which uploads stand out?","What should I watch here?"]) {
        assert.equal(ask(q).targets[0],rows[3],q);
        assert.match(ask(q).text,/15,500 views/);
    }
    assert.equal(ask("सबसे कम लाइक किस वीडियो पर हैं?").targets[0],rows[0]);
    assert.equal(ask("किस वीडियो पर सबसे ज्यादा कमेंट हैं?").targets[0],rows[5]);
    assert.equal(classify("give me the big picture"),"summary");
    assert.equal(classify("what just dropped"),"latest");
    assert.equal(classify("would you explain string theory?"),null);
    assert.equal(ask("What else should I watch?").plan.op,"related");
});

test("a device model may propose a question but cannot write an answer or read the data",async()=>{
    const controller=new AbortController();
    const question="Which upload sparked discussion?";
    let calls=0,cleaned=0;
    const stub={
        availability:async()=>"available",
        create:async options=>({
            prompt:async(query,config)=>{
                assert.equal(query,question);
                assert.equal(options.signal,controller.signal);
                assert.equal(config.responseConstraint.additionalProperties,false);
                calls++;
                return calls===1?'{"action":"highest","field":"comments"}':'{"action":"fake","field":"views"}';
            },
            destroy:()=>cleaned++
        })
    };
    assert.equal(await paraphrase(question,null,controller.signal),"");
    assert.equal(await paraphrase(question,{...stub,availability:async()=>"downloadable"},controller.signal),"");
    assert.equal(await paraphrase("Top 10 after 2023",stub,controller.signal),"");
    assert.equal(await paraphrase(question,stub,controller.signal),"Top 5 by comments");
    assert.equal(await paraphrase(question,stub,controller.signal),"");
    controller.abort();
    assert.equal(await paraphrase(question,stub,controller.signal),"");
    assert.equal(calls,2);
    assert.equal(cleaned,2);
});

test("follow-ups keep the same three rows, including when drawing again",()=>{
    const top=ask("Top three by views",pub);
    assert.deepEqual(values(top),[15500,13200,12300]);
    const next=ask("Compare their comments",pub,top);
    assert.deepEqual(values(next),[95,111,65]);
    assert.match(next.text,/111/);
    assert.deepEqual(values(ask("Show a graph",pub,next)),[95,111,65]);
    assert.deepEqual(values(ask("Now likes",pub,next)),[940,662,487]);
    assert.match(ask("When was it published?",pub,top).text,/17 May 2026/);
    assert.equal(ask("What about the second one's likes?",pub,top).targets[0].likes,662);
    assert.deepEqual(values(ask("And the lowest?",pub,top)),[8100,8400,10500]);
    assert.ok(next.charts[0].points.every(item=>item.url.includes("youtube.com")));
});

test("the selected rows bound all calculations",()=>{
    const narrow={...csv,rows:selectRows(rows,"train",0)};
    assert.deepEqual(values(ask("Top 5 by views",narrow)),[13200,10500]);
    assert.match(ask("Total views",narrow).text,/23,700/);
    assert.equal(ask('views for "Delhi"',narrow).error,true);
    assert.equal(ask("Average views",{rows:[]}).error,true);
    assert.match(ask("How many views?",{...csv,rows:[rows[0]]}).text,/8,100/);
});

test("typed title searches and multiple numerical conditions",()=>{
    assert.match(ask("Show videos about food").note,/food/);
    assert.match(ask("Show average likes for Jaipur videos").text,/650\.5/);
    assert.deepEqual(values(ask("Compare Jaipur vs Mumbai by views")),[26000,23800]);
    assert.deepEqual(values(ask('Compare "train" vs "Jaipur" by average views')),[11850,13000]);
    assert.match(ask("How many videos did they upload?",csv,ask("Top 3 by views")).text,/8 videos/);
    assert.ok(ask("Top 3 gaming videos").error);
    assert.equal(ask("Which are your 3 best performing videos?").targets.length,3);
    assert.equal(ask('Compare "Jaipur food" vs "Train tips" by views').targets.length,2);
    assert.match(ask('Compare “Jaipur food” vs “Train tips” by views').text,/2,300 views/);
    assert.match(ask("How many videos have over 12k views?").text,/3 videos/);
    assert.match(ask("How many videos have the most comments?").text,/1 video at the highest/);
    assert.equal(ask("What did you think of those videos?",csv,ask("Top 3 by views")).error,true);
    assert.match(ask("Show comments for videos with views above 10K and likes below 600").text,/300/);
    assert.match(ask("10 hazar se jyada views wale video dikhao").text,/75,000/);
    assert.deepEqual(values(ask("Top 2 videos by likes with views above 12,000")),[940,662]);
    assert.match(ask("average engagement rate for uploads with more than 10k views").text,/5\.34%/);
    assert.equal(ask("views > 1 lakh").error,true);
    assert.equal(ask("views above 5 or likes below 5").error,true);
});

test("public totals, sample totals and hidden subscriber counts stay distinct",()=>{
    assert.match(ask("How many subscribers?",pub).text,/40,500 subscribers/);
    assert.match(ask("How many videos does this channel have?",pub).text,/200 public videos/);
    assert.match(ask("Total channel views",pub).text,/9,000,000/);
    assert.match(ask("Total views for these videos",pub).text,/91,500/);
    assert.ok(ask("How many subscribers?",{...pub,publicChannel:{subscribers:null}}).error);
    assert.ok(ask("How many subscribers did it gain?",pub).error);
    assert.ok(ask("Which video gained the most subscribers?",pub).error);
    assert.match(ask("How many subscribers did it gain?",csv).text,/624/);
});

test("a public profile uses only the matching channel and its reported creation date",()=>{
    const ctx={...pub,publicChannel:{...pub.publicChannel,handle:"@Travel.Today",created:"2010-03-11",description:"Public trips."}};
    assert.match(ask("Channel profile",ctx).text,/Public trips/);
    assert.match(ask("When did @Travel.Today start?",ctx).text,/11 Mar 2010/);
    assert.match(ask("यह चैनल कब शुरू हुआ?",ctx).text,/11 Mar 2010/);
    assert.match(ask("is channel ko kab banaya?",ctx).text,/11 Mar 2010/);
    assert.match(ask("How many subscribers does @TRAVEL.today have?",ctx).text,/40,500/);
    assert.deepEqual(values(ask("Top 3 by views for @Travel.Today",ctx)),[15500,13200,12300]);
    assert.ok(ask("Top 3 by views for @Travel.TodayPlus",ctx).error);
    assert.ok(ask("When was this channel created?",csv).error);
    assert.ok(ask("When was this channel created?",pub).error);
    assert.match(ask("When was this video published?",ctx).text,/19 Jun 2026/);
});

test("averages, ratios, missing values, and signed figures",()=>{
    assert.match(ask("Average views").text,/11,437\.5/);
    assert.match(ask("Median views").text,/11,750/);
    assert.match(ask("Best like to view ratio").text,/6\.06/);
    assert.match(ask("Overall engagement rate").text,/5\.27%/);
    assert.match(ask("Average likes",daily).text,/14/);
    assert.match(ask("Average likes",daily).note,/2 of 3/);
    assert.deepEqual(values(ask("Bottom 2 days by subscribers",daily)),[-2,0]);
    assert.ok(ask("Engagement rate",{...daily,rows:[daily.rows[2]]}).error);
    assert.equal(ask("How many videos?",daily).error,true);
});

test("date-aware analysis distinguishes upload dates from repeated observations",()=>{
    assert.deepEqual(values(ask("Monthly views")),[58400,33100]);
    assert.deepEqual(values(ask("Compare views in May vs June")),[58400,33100]);
    assert.deepEqual(values(ask("Compare this month vs last month by views")),[33100,58400]);
    assert.match(ask("Average views in June 2026").text,/11,033\.33/);
    assert.match(ask("Show views since 2026-06-02").text,/33,100/);
    assert.match(ask("Show views after 2026-06-02").text,/19,900/);
    assert.match(ask("Average views for the last three videos").text,/11,033\.33/);
    assert.ok(ask("Show view growth").error);
    assert.ok(ask("Show views in January 2021").error);
    assert.match(ask("How often does the channel post?").text,/7 days/);
    assert.match(ask("What is the best day by views?").text,/Sunday/);
    assert.deepEqual(values(ask("Compare last 7 days vs previous 7 days")),[8400,11500]);
    assert.deepEqual(values(ask("Plot daily views",daily)),[100,240,0]);
    const history=[{time:"2026-12-12T19:00:00+05:30",views:120},{time:"2026-12-13T02:00:00+05:30",views:350}];
    const growth=ask("Show views over time",{...csv,rows:[{...rows[0],history}]});
    assert.equal(growth.charts[0].type,"line");
    assert.match(growth.text,/\+230/);
    assert.deepEqual(values(growth),[120,350]);
});

test("research and recommendations use only the supplied text and numbers",()=>{
    assert.deepEqual(values(ask("Count videos by channel",overview)),[5,3]);
    assert.match(ask("Which topics recur?",overview).text,/titles/);
    assert.ok(ask("Which topics get the most views?").charts[0].points.every(p=>p.label.includes("(2)")));
    assert.equal(ask("What should I test next?").plan.op,"suggest");
    assert.ok(similar(rows,rows[3]).every(hit=>hit.row!==rows[3] && hit.score>0));
    assert.match(ask('Show similar videos to "Jaipur food"').text,/share/);
    assert.equal(ask("What's the total duration of these videos?").error,true);
    assert.ok(ask("Estimate earnings",pub).error);
    assert.ok(ask("How much did @AnotherChannel earn?",pub).error);
    assert.ok(ask("Top 3 by views for @AnotherChannel",pub).error);
    assert.ok(ask("What is the capital of France?",pub).error);
    assert.ok(ask("Views between 8000 and 15000",pub).error);
});
