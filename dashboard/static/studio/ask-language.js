"use strict";

// Learn intent from short example utterances. The model only chooses an operation.
// Values, dates and entities are resolved separately against the visible selection.
const AskLanguage = (() => {
    const examples = {
        summary:["how is this channel doing", "summarize performance", "give me the big picture",
            "overview of my data", "tell me about this youtuber", "give a breakdown", "what stands out",
            "is channel ka haal batao", "kaisa perform kar raha", "performance report", "analyse this channel"],
        suggest:["what should I make next", "recommend a topic", "suggest content ideas","how can i improve",
            "grow my channel", "what is working", "what can we learn", "what should I test next",
            "what to post next","agla video kya banau","channel kaise badhaye","अगला वीडियो क्या बनाऊं"],
        top:["highest", "most popular", "which one is winning","biggest hits","best performer","which uploads stand out",
            "most successful", "leading uploads", "which did well","went viral","sabse hit","sabse achha"],
        bottom:["least successful","poorly performing","worst performer","struggling","fewest","underperformed",
            "which ones fell behind","flop","sabse kharab"],
        topics:["what are people posting about","which subjects keep coming up","what is trending","what is this channel known for",
            "recurring themes","topics in the headlines","common title words","trending kya hai"],
        related:["find something similar","other videos like this", "more like that","similar uploads",
            "what else should I watch","recommend related videos","aise aur video"],
        trend:["how did it evolve","over time","trajectory","plot the timeline","time series",
            "draw a line graph","how have these changed","trend over the period"],
        latest:["most recent", "fresh uploads","what just dropped","newest videos","last upload","nayi video"],
        compare:["put them side by side","how do these compare","compare both","difference between them","compare their numbers"]
    };
    const tokens = s => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
    const filler = new Set("a an the of in do to for on is this it my me and are us i that".split(" "));
    function features(s) {
        const words=tokens(s).filter(w=>!filler.has(w));
        const vector=new Set(words);
        for (const word of words) {
            const marked="^"+word+"$";
            for (let i=0;i<marked.length-2;i++) vector.add("~"+marked.slice(i,i+3));
        }
        return vector;
    }
    const training=Object.entries(examples).flatMap(([intent,phrases])=>
        phrases.map(phrase=>({intent,terms:features(phrase)})));
    const df = new Map();
    for (const {terms} of training) for (const t of terms) df.set(t,1+(df.get(t)||0));
    function weight(t) {
        const idf=1+Math.log((1+training.length)/(1+(df.get(t)||0)));
        return idf*idf*(t.startsWith("~")?.18:1);
    }
    const length = terms=>Math.sqrt([...terms].reduce((s,t)=>s+weight(t),0));
    for (const sample of training) sample.norm=length(sample.terms);
    function classify(text) {
        const query=features(text), norm=length(query);
        if (!norm) return null;
        const matches=training.map(({intent,terms,norm:n})=>{
            let dot=0;
            for (const term of terms) if(query.has(term)) dot+=weight(term);
            return {intent,score:dot/(norm*n)};
        }).sort((a,b)=>b.score-a.score);
        const best=matches[0];
        const other=matches.find(m=>m.intent!==best.intent);
        return best.score>=.46 && best.score-other.score>.055 ? best.intent : null;
    }

    const dictionary = {
        "व्यूज":"views","व्यूज़":"views","व्यू":"views","दृश्य":"views","देखा":"views","देखे":"views",
        "लाइक":"likes","लाइक्स":"likes","पसंद":"likes","कमेंट":"comments","कमेंट्स":"comments",
        "टिप्पणियाँ":"comments","सब्सक्राइबर":"subscribers","सब्सक्राइबर्स":"subscribers",
        "वीडियो":"video","वीडियोज":"videos","चैनल":"channel","औसत":"average","कुल":"total","माध्यिका":"median",
        "ग्राफ":"graph","चार्ट":"chart","तुलना":"compare","कितने":"how many","कितनी":"how many",
        "किस":"which","कौन":"which","पिछले":"last","दिन":"days","महीने":"months","लाख":"lakh","करोड़":"crore",
        "हजार":"thousand","हज़ार":"thousand","टॉप":"top","इंगेजमेंट":"engagement","इसका":"its",
        "उसके":"its","इनके":"their","नया":"latest","वृद्धि":"growth","रुझान":"trend","ट्रेंड":"trend",
        "ज्यादा":"more","ज़्यादा":"more","कम":"less","सबसे":"most","दिखाओ":"show","बताओ":"show",
        "और":"and","का":"","की":"","के":"","से":"se","पर":"","है":"","हैं":"","में":"",
        ausat:"average",kul:"total",kitne:"how many",kitni:"how many",kitna:"how many",
        konsa:"which",kaunsi:"which",kaunsa:"which",kis:"which",kaun:"which",din:"days",
        pichle:"last",pichhle:"last",pichlay:"last",lakh:"lakh",hazaar:"thousand",hazar:"thousand",
        two:"2",three:"3",four:"4",five:"5",ten:"10",teen:"3",paanch:"5","तीन":"3","दो":"2","पांच":"5","पाँच":"5",
        sabse:"most",zyada:"more",jyada:"more",jada:"more",kam:"less",dekha:"views",dekhe:"views",
        uske:"its",uski:"its",iska:"its",iske:"its",inki:"their",inke:"their",aur:"and",batao:"show",
        dikhao:"show",dikhaye:"show",ka:"",ki:"",ke:"",ko:"",pe:"",hai:"",hain:""
    };
    function normalize(text) {
        return text.normalize("NFKC").toLowerCase().replace(/[०-९]/g,c=>c.charCodeAt(0)-2406)
            .replace(/[\p{L}\p{M}]+/gu,w=>Object.hasOwn(dictionary,w)?dictionary[w]:w)
            .replace(/\bmost\s+(more|adhik|अधिक|jyade)\b/g,"top")
            .replace(/\bmost\s+less\b/g,"bottom").replace(/सबसे अच्छे|most अच्छे|most अच्छा/g,"best")
            .replace(/\bwatch\s*(?:time|hours?)\b/g,"hours")
            .replace(/\b(?:interactions?|engagement|engaging)(?:\s+rate)?\b/g,"rate")
            .replace(/\bengaged views?\b/g,"engaged")
            .replace(/\b(?:viewed|views?|reach|plays?|viewership)\b/g,"views")
            .replace(/\b(?:likes?|liked)\b/g,"likes").replace(/\b(?:comments?|commented|discussed|replies)\b/g,"comments")
            .replace(/\b(?:subscribers?|subs)\b/g,"subscribers").replace(/\bimpressions?\b/g,"impressions")
            .replace(/(?<=\d),(?=\d)/g,"").replace(/[?!।,]/g," ").replace(/\s+/g," ").trim();
    }
    const field="views|likes|comments|rate|hours|subscribers|impressions|engaged";
    const scales={k:1e3,thousand:1e3,m:1e6,million:1e6,b:1e9,billion:1e9,lakh:1e5,lakhs:1e5,crore:1e7};
    function restrictions(s) {
        const rules=[];
        const num="(-?\\d+(?:\\.\\d+)?)\\s*(thousand|million|billion|lakhs?|crore|k|m|b|%)?";
        const op="(>=|<=|>|<|=)";
        const check=(key,cmp,n,scale)=>{
            rules.push({key,cmp,n:Number(n)*(scales[scale]||1),invalid:scale==="%"&&key!=="rate"});
            return " ";
        };
        const text=s.replace(/\b(?:at least|no less than|minimum of)\b/g,">=")
            .replace(/\b(?:at most|no more than|up to)\b/g,"<=")
            .replace(/\b(?:above|over|more than|greater than|exceeding|se more)\b/g,">")
            .replace(/\b(?:below|under|less than|fewer than|se less)\b/g,"<")
            .replace(/\b(?:equal to|exactly)\b/g,"=")
            .replace(new RegExp("\\b("+field+")\\s*"+op+"\\s*"+num,"g"),(_,k,c,n,u)=>check(k,c,n,u))
            .replace(new RegExp(op+"\\s*"+num+"\\s*("+field+")\\b","g"),(_,c,n,u,k)=>check(k,c,n,u))
            .replace(new RegExp(num+"\\s*"+op+"\\s*("+field+")\\b","g"),(_,n,u,c,k)=>check(k,c,n,u))
            .replace(new RegExp(num+"\\s*("+field+")\\s*"+op,"g"),(_,n,u,k,c)=>check(k,c,n,u));
        return {rules,text};
    }

    const months="january february march april may june july august september october november december".split(" ");
    function calendar(s) {
        const periods=[];
        const matches=s.matchAll(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\s+(\d{4}))?/g);
        for (const [full,name,year] of matches) {
            if (name==="may" && !year && /\bmay (i|we|you|be|have)\b/.test(s)) continue;
            const index=months.findIndex(m=>m.startsWith(name.slice(0,3)));
            periods.push({label:full[0].toUpperCase()+full.slice(1),month:String(index+1).padStart(2,"0"),year});
        }
        if (!periods.length) {
            const year=s.match(/\b(?:in|during|from|for)\s+((?:19|20)\d\d)\b(?!-)/);
            if (year) periods.push({label:year[1],year:year[1]});
        }
        return periods;
    }

    // Resolve topic phrases in ordinary requests such as "top cricket videos"
    // and "compare cricket vs football by comments". Unknown titles must yield
    // an explicit no-match result instead of an answer across all videos.
    function topicPhrases(text) {
        const strip=phrase=>phrase.replace(/\b(the|all|video|videos|upload|uploads|titles|those|these|my)\b/g," ").trim();
        const clean=phrase=>{
            const t=strip(phrase);
            if (!t || t.length>80 || t.split(/\s+/).length>7 || !/\p{L}/u.test(t)) return "";
            if (/\b(performing|yours?|he|she|they|her|his|them|their|recommend|watch|please|successful|did|does|discussed|least|watched|played|viewed|liked|commented)\b/.test(t)) return "";
            if (/\b(views|likes|comments|rate|hours|subscribers|impressions|seen|top|highest|lowest|ranking|ranked|bottom|first|last|current|past|oldest|latest|newest|best|most|worst|least|recent|total|each|every|many|how|what|when|which|channel|daily|month|weekly|date|day|week|previous|prior|show|plot|compare|yesterday|today|similar|related|other|same|different|number|count|public|published|this|his|her|their|its|those|of|got|that|has|have|from|new|any|selected|matching|filtered|popular|trending|viral|with|above|below|average|median|per|for|by|time|than|between|over|and|or|to|did|do|is|was|who|kitne|which|bhai|mere|sabhi|sab|me|par|wale|wali|wala|isne|there|can|you|एक|किस|सभी)\b/.test(t)) return "";
            return t;
        };
        const pair=text.match(/^(?:please )?(?:compare |difference between )?(.+?)\s+(?:vs\.?|versus)\s+(.+?)(?:\s+(?:by|on|for|in terms of)\s+.+)?$/);
        if (pair) {
            const terms=[clean(pair[1]),clean(pair[2])];
            if (terms.every(Boolean)) return terms;
        }
        const marker=text.match(/(?:^|\b(?:popular|best|worst|highest|lowest|views|likes|comments|for|about|show|list|these|find|of|top(?: \d+)?|bottom(?: \d+)?)\s+)([\p{L}\p{M}\p{N}#-]+(?:\s+[\p{L}\p{M}\p{N}#-]+){0,4})\s+(?:videos?|uploads?)\b/gu);
        if (!marker) return [];
        const phrase=marker.at(-1).replace(/\s+(?:videos?|uploads?)$/,"");
        const term=clean(phrase.split(/\b(?:popular|best|worst|highest|lowest|views|likes|comments|for|about|show|list|these|find|of|top(?: \d+)?|bottom(?: \d+)?)\s+/).at(-1));
        return term?[term]:[];
    }
    function plan(question, previous, active="views") {
        const terms=[];
        const raw=question.trim().replace(/["“]([^"”]+)["”]|(?:^|\s)'([^']+)'/g,(_,t,u)=>{terms.push((t||u).trim());return " ";});
        let s=normalize(raw);
        const ratio=s.match(/\b(likes|comments|subscribers)(?:[- ]+to[- ]+|\/| per )(?:1000 |100 )?views\b/);
        if (ratio) s=s.replace(ratio[0],ratio[1]);
        else if (/\b(ratio|per 1000|per 100|correlation)\b/.test(s)) return {op:"clarify"};
        if (/\b(revenue|income|money|earnings?|earn|profit|cpm|rpm|retention|gender|demographics?|audience age|dislikes?|ctr|click.through|watch duration|country|location|salary|sponsors?|monetiz\w*|shares?|sentiment|predict\w*|forecast|net worth|paise|kamai|kama\w*|best time|upload time)\b|कमाई|आय |पैसे|कमा|उम्र/.test(s))
            return {op:"unavailable"};
        if (/@[\p{L}\d]|https?:/u.test(s)) return {op:"switch"};
        const chart=/\b(graph|chart|plot|draw|visuali[sz]e|bars?|line)\b/.test(s);
        const line=/\b(line|timeline|trend)\b/.test(s);
        const dates=s.match(/\b\d{4}-\d\d-\d\d\b/g)||[];
        const periods=calendar(s);
        for (const relative of s.matchAll(/\b(last|this|previous|current) month\b/g)) {
            periods.push({label:relative[0],offset:["last","previous"].includes(relative[1])?-1:0});
        }
        if (periods.length===1 && periods[0].offset===-1 && /\b(change\w*|compare|vs|growth)\b/.test(s))
            periods.push({label:"this month",offset:0});
        if ((dates.length && periods.length) || periods.length>2 || dates.length>2) return {op:"clarify"};
        const window=s.match(/\b(?:last|past|recent)\s+(\d+)\s*(day|week|month)s?\b/);
        const days=window ? +window[1]*({day:1,week:7,month:30}[window[2]]) : /\blast week\b/.test(s)?7:0;
        const comparePeriods=!!days && /\b(previous|prior|preceding|before|vs)\b/.test(s);
        const frequency=/\b(how often|upload frequency|posting frequency|posting schedule|upload schedule|cadence|how many baar|how frequently|regularly|regularity)\b/.test(s);
        if (window) s=s.replace(window[0]," ");
        if (!terms.length && !dates.length && !periods.length && /[a-z]/.test(s) && !/[\u0900-\u097f]/.test(s))
            terms.push(...topicPhrases(s));
        let {text,rules}=restrictions(s.replace(/\bover time\b/g,"trend"));
        if (rules.some(r=>r.invalid) || /[<>]|(?:\bbetween\s+\d+\s+and\s+\d+\b)/.test(text) ||
            (rules.length>1 && /\bor\b/.test(s))) return {op:"clarify"};
        const keys=[...new Set(text.match(new RegExp("\\b("+field+")\\b","g"))||[])];
        const limit=text.match(/\b(?:top|bottom|first|last|worst|latest|best|recent|compare|highest|lowest)\s*(\d+)\b|\b(\d+)\s+(?:most|least|best|worst|latest|top|biggest|videos?|uploads?)\b/);
        const n=limit ? Number(limit[1]||limit[2]) : 0;
        const weekdays=/\b(weekdays?|day of (the )?week|best day|which day|best posting day)\b/.test(text);
        const group=/\b(weekly|by week|per week|week wise)\b/.test(text)?"week":
            /\b(monthly|by month|per month|each month|month wise)\b/.test(text)?"month":
            /\b(daily|by date|by day|day wise|per day|each day)\b/.test(text)?"day":"";
        const avg=/\b(mean|average|avg)\b/.test(text);
        const stats=avg?"average":/\bmedian\b/.test(text)?"median":/\b(sum|total|combined|overall)\b/.test(text)?"total":"";
        const low=/\b(bottom|lowest|least|fewest|minimum|min|worst)\b/.test(text);
        const high=/\b(best|top|most|highest|maximum|max|leading|most popular|viral|popular|winner)\b/.test(text);
        const recent=/\b(latest|newest|recent|oldest|earliest|last upload|last video)\b/.test(text)||/\blast \d+\b/.test(text);
        const compare=/\b(vs|versus|compare|comparison|difference)\b/.test(text);
        const reference=/\b(their|those|them|both|same ones|these ones|in dono)\b/.test(text);
        const singular=/\b(its|it|that one|that video|this one|that upload|winner)\b/.test(text);
        const follow=previous && /^(?:and|now|what about|how about|also|instead|then|same|show their|show its)\b/.test(text);
        const match=classify(raw);
        const inferred=match || classify(text);
        const count=/\b(how many|count|number of)\s+(?:of the |different |unique )?(?:uploads?|videos?|days?|channels?)\b/.test(text);
        const channel=/\b(channel|lifetime|all time)\b/.test(text);
        const isVideo=/\b(uploads?|videos?)\b/.test(text);
        let op;
        if ((channel && /\b(started?|start|created?|join|joined|launch\w*|began|founded|start date|creation|kab|bana|banaya|shuru)\b|कब|शुरू|बना/.test(text)) ||
            /\b(when did (they|he|she) (join|start)|when did this youtuber start|when was it created)\b/.test(text)) op="created";
        else if (!keys.length && /\b(channel profile|channel bio|channel description|tell me about this channel|tell me about this youtuber|describe this channel|channel bare)\b/.test(text)) op="profile";
        else if (/\b(duration|length|age|address|repost|unsubscribed|traffic source|reach percentage|description|channel creation|founded|birthday)\b/.test(text)) op="unavailable";
        else if (!keys.length && (/\b(who is this|which channel is this|channel name|channel naam|naam kya|channel called)\b|चैनल का नाम|नाम क्या/.test(text))) op="identity";
        else if (weekdays && !/\b(days? ago|on which date)\b/.test(text)) op="weekdays";
        else if (frequency) op="frequency";
        else if (periods.length===2) op="calendar";
        else if (comparePeriods) op="periods";
        else if (/\b(by channel|per channel|which channel|top channels?)\b/.test(text) || (/\bchannels\b/.test(text)&&!count)) op="channels";
        else if (/\b(related|similar)\b/.test(text)) op="related";
        else if (/\b(when|date was|what date|publish date|upload date|published when|kab)\b/.test(text) && !keys.length) op="published";
        else if (/\b(what (videos? )?should i watch|what to watch|what can i watch|videos? to watch|watch first|kya dekhu)\b/.test(text)) op="top";
        else if (/\b(gaining traction|grow kar|growing|going up|increasing|declining|grew|falling)\b/.test(text)) op="trend";
        else if (/\b(characterize|tell me about (him|her|them)|describe this channel)\b/.test(text)) op="summary";
        else if (inferred==="related" || /\brecommendations?\b/.test(text)) op="related";
        else if (/\b(suggest|advice|ideas?|improve|strategy|tips|recommend|should i|should we|why|kyu|kyun|kaise)\b/.test(text)) op="suggest";
        else if (/\b(keywords?|topics?|words?|themes?|trending|channel about|content about|known for|sort of content|kind of content)\b/.test(text)||inferred==="topics") op="topics";
        else if (inferred==="suggest" && !keys.length && !high && !low) op="suggest";
        else if (count && (low || high) && keys.length) op="ties";
        else if (count) op=/\bchannels\b/.test(text)?"countChannels":"count";
        else if (group || /\b(trends?|timeline|growth|change|over time|history)\b/.test(text) || (line&&!high&&!low)) op="trend";
        else if (recent||inferred==="latest") op="latest";
        else if (low||high || (n && isVideo && !stats)) op=low?"bottom":"top";
        else if (stats) op=stats;
        else if (compare || /\b(each|list|breakdown|per video|by video|rank|ranking)\b/.test(text)) op="compare";
        else if (inferred) op=inferred;
        else if (/\b(summary|summar\w+|overview|analyse|analyze|insights?|perform\w*|stats|details|report|breakdown|tell me about)\b/.test(text)) op="summary";
        else if (terms.length || rules.length || keys.length) op=chart?"compare":"total";
        else if (chart && !previous) op="compare";
        else if (previous && (chart || (follow && /^(and|now|what about|how about|also|instead|then|same) (the )?(second|third|first one|those|them|both)$/.test(text)))) op=previous.plan.op;
        else op="clarify";

        const explicitKeys=keys.length>0;
        const last=previous?.plan;
        if (last && chart && !explicitKeys && !terms.length && !rules.length && !days && !dates.length && !periods.length &&
            !low && !high && !group && !stats && !compare && !recent && !line && !inferred)
            return {op:"redraw"};
        const target=previous?.targets?.length && !terms.length && !/\b(all|overall)\b/.test(text) &&
            (reference || singular || /\b(second|third|first one)\b/.test(text)) ?
            (/\bsecond\b/.test(text)?2:/\bthird\b/.test(text)?3:singular||/\bfirst one\b/.test(text)?1:-1) : 0;
        const again=last && !target && !terms.length && !rules.length && !days && !dates.length && !group && !periods.length &&
            (follow || (chart && !explicitKeys && !stats && !low && !high && !group && !compare && !recent));
        if (again && !stats && !low && !high && !group && !compare && !recent && op!=="unavailable" &&
            (explicitKeys || chart) && ["top","bottom","compare","average","median","total","latest","trend","weekdays"].includes(last.op)) op=last.op;
        if (!keys.length) keys.push(rules[0]?.key || ((follow || target || chart || (low && text.length<20)) && last?.keys[0]) || active);
        const repeatTargets=again && last.target && op===last.op;
        const scope=again ? last : {};
        if (again && chart && !explicitKeys) keys.splice(0,keys.length,...last.keys);
        const title=text.match(/\b(?:about|mentioning|containing|titled|named|on the topic of|videos on)\s+(.+?)(?:\s+(?:with|over|by|in the last|by date|got|have|had|has|received)\b|$)/);
        if (!terms.length && title && !follow && !/\b(videos?|channel|data|views|likes|comments|youtuber|uploads|metrics|this|that|these|them|him|her)\b/.test(title[1])) {
            terms.push(title[1].trim());
            if (op==="clarify") op="top";
        }
        if (ratio) {
            if (rules.length || keys.length>1 || !["top","bottom","total","average","compare"].includes(op)) return {op:"clarify"};
            op="ratio";
        }
        return {
            op,keys,explicitKeys,chart,line,target:repeatTargets?-1:target,channel,isVideo,terms:scope.terms||terms,days:scope.days||days,
            rules:scope.rules||rules,dates:scope.dates||dates,group:group||scope.group||"",text,
            stats:stats||scope.stats,compare,limit:n||scope.limit||0,periods:scope.periods||periods,
            oldest:/\b(oldest|earliest)\b/.test(text), change:/\b(growth|change|increase|decrease|gained|gaining traction|grow kar|growing|going up|increasing|declining|grew|falling)\b/.test(text),
            per:ratio?.[0].includes("1000")?1000:100, low, follow:!!again
        };
    }
    return {plan,classify,tokens,normalize};
})();
if (typeof module!=="undefined") module.exports=AskLanguage;
