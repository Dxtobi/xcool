// Importer: pick PDF / DOCX / TXT via file input and turn into Course + Reader + Audio-lessons
// Uses pdf.js (global pdfjsLib) for PDFs and mammoth for DOCX. Falls back to plain text.
window.Importer = (function () {
  var COLORS = ["#58cc02","#1cb0f6","#ff9600","#ce82ff","#ff4b4b","#ffc800","#2ec4b6","#e84393"];
  var ICONS = ["📄","📚","📝","🎓","💡","🔬","🧠","📖"];

  function hashId(s) {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "doc";
  }
  function uid() { return Math.random().toString(36).slice(2, 8); }

  // ---- loaders (Promise-based, no hang) ----
  function loadScript(src) {
    return new Promise(function (res, rej) {
      if (document.querySelector('script[src="'+src+'"]')) {
        // already present, wait a tick
        setTimeout(res, 50);
        return;
      }
      var s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = function(){ res(); };
      s.onerror = function(){ rej(new Error("Failed to load "+src)); };
      document.head.appendChild(s);
    });
  }
  async function ensurePdfJs() {
    if (window.pdfjsLib) return;
    // Use stable 3.11.174 (works without ES module)
    var base = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
    try {
      await loadScript(base + "pdf.min.js");
      if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.js";
      }
    } catch (e) { throw new Error("PDF engine failed to load (check internet). Try TXT/DOCX. " + e.message); }
    if (!window.pdfjsLib) throw new Error("pdf.js not available after load");
  }
  async function ensureMammoth() {
    if (window.mammoth) return;
    await loadScript("https://unpkg.com/mammoth@1.8.0/mammoth.browser.min.js");
    // give it a tick
    await new Promise(function(r){ setTimeout(r,80); });
  }

  function readFileAsArrayBuffer(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = function () { rej(new Error("Could not read " + (file && file.name ? file.name : "file") + ". Try picking the file again.")); };
      r.readAsArrayBuffer(file);
    });
  }
  function readFileAsText(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = function () { rej(new Error("Could not read " + (file && file.name ? file.name : "file") + ". Try picking the file again.")); };
      r.readAsText(file);
    });
  }

  async function extractPdfText(arrayBuffer, onProgress) {
    if (!window.pdfjsLib) throw new Error("pdf.js not loaded");
    var pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    var texts = [];
    var total = pdf.numPages;
    for (var i = 1; i <= total; i++) {
      if (onProgress) onProgress("Reading page "+i+"/"+total+"...");
      var page = await pdf.getPage(i);
      var content = await page.getTextContent();
      var str = content.items.map(function (it) { return it.str; }).join(" ");
      texts.push(str);
      if (texts.join(" ").length > 120000) { onProgress&&onProgress("Truncated large document at page "+i); break; }
      // yield to UI every 5 pages
      if (i%5===0) await new Promise(function(r){ setTimeout(r, 10); });
    }
    return texts.join("\n\n");
  }
  async function extractDocxText(arrayBuffer) {
    if (!window.mammoth) throw new Error("mammoth not loaded");
    var result = await window.mammoth.extractRawText({ arrayBuffer: arrayBuffer });
    return result.value || "";
  }

  async function extractText(file, onProgress) {
    var name = (file.name || "").toLowerCase();
    function prog(m){ try{ onProgress&&onProgress(m); }catch(e){} console.log("[Importer]", m); }
    if (name.endsWith(".pdf")) {
      prog("Loading PDF engine...");
      var ab = await readFileAsArrayBuffer(file);
      prog("PDF loaded ("+Math.round(ab.byteLength/1024)+" KB), extracting text...");
      try {
        await ensurePdfJs();
        prog("Engine ready, reading pages...");
        var txt = await extractPdfText(ab, prog);
        prog("Extracted "+txt.length+" chars");
        return txt;
      } catch (e) {
        console.warn("pdf extract fail", e);
        prog("PDF extract failed: "+e.message);
        throw new Error("PDF failed: "+e.message+" — Is this a scanned/image PDF? Try exporting as text PDF, or use DOCX/TXT.");
      }
    } else if (name.endsWith(".docx")) {
      prog("Loading DOCX engine...");
      var ab2 = await readFileAsArrayBuffer(file);
      try {
        await ensureMammoth();
        prog("Reading DOCX...");
        if (!window.mammoth) throw new Error("mammoth not loaded (offline?)");
        var t = await extractDocxText(ab2);
        prog("Extracted "+t.length+" chars");
        return t;
      } catch (e) {
        console.warn("docx extract fail", e);
        throw new Error("DOCX failed: "+e.message+" — Try saving as TXT or PDF.");
      }
    } else {
      prog("Reading text file...");
      var txt2 = await readFileAsText(file);
      prog("Extracted "+txt2.length+" chars");
      return txt2;
    }
  }

  function cleanText(t) {
    return String(t || "").replace(/\r/g, "").replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function splitSentences(paragraph) {
    return paragraph.split(/(?<=[.!?])\s+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function shuffle(a) { a=a.slice(); for(var i=a.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)); var t=a[i];a[i]=a[j];a[j]=t; } return a; }
  var STOP = { "the":1,"is":1,"are":1,"was":1,"were":1,"be":1,"been":1,"being":1,"a":1,"an":1,"and":1,"or":1,"of":1,"to":1,"in":1,"for":1,"on":1,"with":1,"as":1,"by":1,"at":1,"from":1,"that":1,"this":1,"it":1,"its":1,"which":1,"will":1,"can":1,"has":1,"have":1,"had":1,"not":1,"but":1,"also":1,"such":1,"into":1,"than":1,"then":1,"when":1,"what":1,"how":1,"why":1,"if":1,"we":1,"you":1,"they":1,"he":1,"she":1,"i":1,"our":1,"their":1,"his":1,"her":1,"may":1,"one":1,"two":1,"three":1,"all":1,"any":1,"each":1,"other":1,"some":1,"are":1 };
  function tokenize(s){ return (s.toLowerCase().match(/[a-z]{2,}/g)||[]).filter(function(w){return !STOP[w] && w.length>2;}); }
  function extractKeywords(text, n){
    var freq={}; tokenize(text).forEach(function(w){ freq[w]=(freq[w]||0)+1; });
    // also capture Capitalized phrases (likely terms)
    var caps = text.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\b/g) || [];
    caps.forEach(function(p){ var k=p.toLowerCase(); if(k.split(/\s+/).length<=3 && !STOP[k]) freq[k]=(freq[k]||0)+2; });
    var arr=Object.keys(freq).map(function(k){return {w:k,c:freq[k]};});
    arr.sort(function(a,b){return b.c-a.c;});
    return arr.slice(0, n||12).map(function(x){return x.w;});
  }
  function scoreSentences(sents, keywords){
    var kwSet={}; keywords.forEach(function(k){kwSet[k]=1;});
    return sents.map(function(s,i){
      var toks=tokenize(s);
      var score=0; toks.forEach(function(w){ if(kwSet[w]) score+=2; if(w.length>7) score+=0.5; });
      if(/is defined as|means|refers to|is called|is a |is an |: | — |\(/.test(s)) score+=4;
      if(s.length>40 && s.length<180) score+=1;
      if(i===0) score+=1.5;
      // penalize very short/long
      if(s.length<30) score-=2;
      if(s.length>260) score-=1;
      return {s:s, score:score, idx:i};
    }).sort(function(a,b){return b.score-a.score;});
  }
  function extractDefinitions(text){
    var defs=[];
    var sents=splitSentences(text);
    sents.forEach(function(s){
      var m;
      // pattern: Term is defined as ... | Term is ... | Term: definition | Term — definition
      if((m=s.match(/^(.{2,40}?)\s+is\s+(?:defined\s+as\s+)?(.{10,120})/i))) { defs.push({term: m[1].trim().replace(/^[^A-Za-z0-9]+/,"").slice(0,40), def: m[2].trim().slice(0,140)}); }
      else if((m=s.match(/^(.{2,40}?)\s*[:—–]\s*(.{10,120})/))) { if(m[1].split(/\s+/).length<=5) defs.push({term:m[1].trim(), def:m[2].trim().slice(0,140)}); }
      else if((m=s.match(/^(.{2,30}?)\s*\(([^)]{2,20})\)\s+is\s+(.{10,120})/))) { defs.push({term:m[1].trim()+" ("+m[2].trim()+")", def:m[3].trim().slice(0,140)}); }
    });
    // deduplicate by term
    var seen={}; var out=[];
    defs.forEach(function(d){ var k=d.term.toLowerCase(); if(!seen[k] && d.term.length>2 && d.def.length>10){ seen[k]=1; out.push(d); }});
    return out.slice(0,8);
  }
  function chunkIntoLessons(text, maxLessons) {
    var paras = text.split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(function (p) { return p.length > 40; });
    if (paras.length < 3) {
      var sens = splitSentences(text).filter(function (s) { return s.length > 30; });
      paras = [];
      for (var i = 0; i < sens.length; i += 4) paras.push(sens.slice(i, i + 4).join(" "));
    }
    if (paras.length > 40) paras = paras.slice(0, 40);
    var lessonsParas = [];
    var per = Math.max(2, Math.ceil(paras.length / (maxLessons || 5)));
    for (var i = 0; i < paras.length; i += per) lessonsParas.push(paras.slice(i, i + per));
    return lessonsParas;
  }
  function makeSmartCards(paras, definitions, keywords){
    var text = paras.join(" ");
    var sents = splitSentences(text).filter(function(s){return s.length>25 && s.length<260;});
    var scored = scoreSentences(sents, keywords);
    var cards=[];
    // priority: definitions
    definitions.slice(0,2).forEach(function(d){
      cards.push({ front: "What is "+d.term+"?", back: d.def });
      cards.push({ front: d.term, back: d.def });
    });
    // top scored sentences as Q/A
    scored.slice(0,3).forEach(function(o){
      var s=o.s;
      // turn into question if contains definition
      if(/ is /.test(s) && s.length<140){
        var parts=s.split(/\s+is\s+/);
        if(parts.length===2 && parts[0].length<40) cards.push({ front: "What is "+parts[0].trim()+"?", back: parts[1].trim().slice(0,200) });
        else cards.push({ front: s.slice(0,90), back: s.slice(0,220) });
      } else {
        // cloze style
        var kw = keywords.find(function(k){ return s.toLowerCase().indexOf(k)>=0; });
        if(kw) cards.push({ front: s.replace(new RegExp(kw,"i"), "____") + "  (fill the term)", back: kw + " — " + s.slice(0,180) });
        else cards.push({ front: s.slice(0,100), back: s.slice(0,220) });
      }
    });
    // deduplicate and cap 4
    var seen={}; var uniq=[];
    cards.forEach(function(c){ var k=c.front.toLowerCase().slice(0,50); if(!seen[k]){ seen[k]=1; uniq.push(c); }});
    return uniq.slice(0,4);
  }
  function makeQuestions(paras, keywords, definitions){
    var text = paras.join(" ");
    var sents = splitSentences(text).filter(function (s) { return s.length > 25 && s.length < 260; });
    if (!sents.length) sents = [text.slice(0, 180)];
    var scored = scoreSentences(sents, keywords);
    var top = scored.slice(0,6).map(function(o){return o.s;});
    var qs=[];
    // 1) Definition MC: What is <term>?
    if(definitions.length){
      var d = definitions[0];
      var distractors = definitions.slice(1,4).map(function(x){return x.def.slice(0,80);});
      if(!distractors.length) distractors = top.slice(1,4).map(function(s){return s.slice(0,80);});
      while(distractors.length<3) distractors.push("None of the above");
      var opts = shuffle([d.def.slice(0,90)].concat(distractors.slice(0,3)));
      var ans = opts.indexOf(d.def.slice(0,90));
      qs.push({ type:"mc", q:"What is "+d.term+"?", options: opts, answer: ans>=0?ans:0, explain: d.term+": "+d.def });
    }
    // 2) Fill blank with important keyword
    var kw = keywords[0] || "";
    if(kw){
      var sentWithKw = top.find(function(s){ return s.toLowerCase().indexOf(kw)>=0; }) || top[0];
      if(sentWithKw){
        var blanked = sentWithKw.replace(new RegExp("\\b"+kw+"\\b","i"), "____");
        if(blanked!==sentWithKw) qs.push({ type:"fill", q: blanked, accept:[kw.toLowerCase(), kw], explain:"Answer: "+kw+" — "+sentWithKw.slice(0,120) });
      }
    }
    // 3) True/False from top sentence, with false variant via negation if needed
    if(top.length){
      var tf = top[0].slice(0,150);
      qs.push({ type:"tf", q: tf, answer:true, explain:"Directly stated: "+tf.slice(0,90) });
      // add a false one by slight alteration (only if we have 2nd)
      if(top.length>1 && qs.length<5){
        var falseSent = top[1].slice(0,120) + " (always/never).";
        // make it false by claiming universal — heuristic false
        qs.push({ type:"tf", q: falseSent, answer:false, explain:"The document does not claim this universally. Original: "+top[1].slice(0,90) });
      }
    }
    // 4) MC: which statement is supported?
    if(top.length>=3){
      var correct = top[0].slice(0,90);
      var baseOpts = [
        {t:correct, correct:true},
        {t:top[1].slice(0,90), correct:false},
        {t:top[2].slice(0,90), correct:false},
        {t:"None of the above", correct:false}
      ];
      // make distractors plausible by swapping a keyword
      if(keywords[1]){
        baseOpts[1].t = baseOpts[1].t.replace(top[1].split(/\s+/)[3]||""," "+keywords[1]+" ");
      }
      var shuffled = shuffle(baseOpts);
      var ansIdx = shuffled.findIndex(function(x){return x.correct;});
      qs.push({ type:"mc", q:"According to the document, which is correct?", options: shuffled.map(function(x){return x.t;}), answer: ansIdx, explain: correct });
    }
    // 5) Match: term ↔ definition
    if(definitions.length>=3){
      var pairs = definitions.slice(0,4).map(function(d){ return [d.term, d.def.slice(0,55)]; });
      qs.push({ type:"match", pairs: pairs, explain:"Match each term to its definition." });
    } else if(top.length>=4){
      var pairs2 = top.slice(0,4).map(function(s,i){ var kw2=keywords[i]||"Point "+(i+1); return [kw2.slice(0,25)+": "+s.slice(0,20), s.slice(0,55)]; });
      qs.push({ type:"match", pairs: pairs2, explain:"Match each point to its continuation." });
    }
    // ensure 5-6 qs, dedup
    return qs.slice(0,6);
  }

  function buildCourseFromText(rawText, fileName, opts) {
    var text = cleanText(rawText);
    if (!text || text.length < 100) throw new Error("Document too short or unreadable. Try another PDF/DOCX.");
    var base = (fileName || "Document").replace(/\.(pdf|docx|txt)$/i, "");
    var courseId = "user-" + hashId(base) + "-" + uid();
    var lessonsParas = chunkIntoLessons(text, 6);
    var color = COLORS[Math.floor(Math.random() * COLORS.length)];
    var icon = ICONS[Math.floor(Math.random() * ICONS.length)];
    var globalKeywords = extractKeywords(text, 15);
    var globalDefs = extractDefinitions(text);
    var units = [];
    var readerEntries = [];
    lessonsParas.forEach(function (paras, idx) {
      var lessonId = courseId + "-l" + (idx + 1);
      var paraText = paras.join(" ");
      var localKeywords = extractKeywords(paraText, 10);
      if (!localKeywords.length) localKeywords = globalKeywords.slice(0,6);
      var localDefs = extractDefinitions(paraText);
      var title = "";
      if (localDefs.length) title = localDefs[0].term;
      else if (localKeywords.length) title = localKeywords[0].charAt(0).toUpperCase()+localKeywords[0].slice(1);
      var headSent = splitSentences(paras[0]||"")[0] || paras[0] || "";
      if (headSent) {
        if (title && headSent.toLowerCase().indexOf(title.toLowerCase())<0) title = title + ": " + headSent.slice(0, 50);
        else if (!title) title = headSent.slice(0, 60);
      }
      title = title.replace(/\n/g," ").trim().slice(0,70);
      if (title.length>67) title=title.slice(0,67)+"...";
      title = title.replace(/^[^\w]+/,"") || ("Lesson "+(idx+1));
      var cards = makeSmartCards(paras, localDefs, localKeywords);
      if (!cards.length) cards = [{ front: "Key point", back: paras[0].slice(0, 200) }];
      var questions = makeQuestions(paras, localKeywords, localDefs);
      var lesson = { id: lessonId, title: title, cards: cards, questions: questions };
      var unitIdx = idx < Math.ceil(lessonsParas.length / 2) ? 0 : 1;
      if (!units[unitIdx]) units[unitIdx] = { id: courseId + "-u" + (unitIdx + 1), title: unitIdx === 0 ? "Part 1" : "Part 2", lessons: [] };
      units[unitIdx].lessons.push(lesson);
      readerEntries.push({ id: "r-" + lessonId, course: base, title: title, paras: paras });
    });
    var course = {
      id: courseId,
      title: base,
      code: "DOC",
      icon: icon,
      color: color,
      big: fileName + " · " + Math.round(text.length / 1000) + "k chars · " + lessonsParas.length + " lessons (smart offline)",
      units: units,
      fileName: fileName,
      createdAt: new Date().toISOString()
    };
    return { course: course, reader: readerEntries };
  }

  async function importFile(file, onProgress) {
    if (!file) throw new Error("No file");
    var ext = (file.name || "").toLowerCase();
    if (!ext.match(/\.(pdf|docx|txt)$/)) throw new Error("Only .pdf, .docx, .txt supported. You sent: "+file.name);
    if (file.size > 15 * 1024 * 1024) throw new Error("File too large (max 15 MB). Your file: "+Math.round(file.size/1024/1024)+" MB");
    var text = await extractText(file, onProgress);
    text = cleanText(text);
    console.log("[Importer] cleaned length", text.length, "preview", text.slice(0,120));
    if (!text || text.length < 80) throw new Error("Could not extract text (got "+(text?text.length:0)+" chars). Is this a scanned/image PDF? Export as text PDF or save as DOCX/TXT. Tip: try opening the PDF → Select All → Copy → Paste into a .txt file.");
    var built = buildCourseFromText(text, file.name);
    // persist via Store
    if (window.Store && window.Store.saveUserCourse) {
      window.Store.saveUserCourse(built.course, built.reader);
      if (window.reloadCurriculum) window.reloadCurriculum();
    }
    // optional: try free AI upgrade if key exists, non-blocking
    if (window.AI_Generate && window.Store && (window.Store.getHFKey && window.Store.getHFKey() || window.Store.getGeminiKey && window.Store.getGeminiKey())) {
      // fire-and-forget upgrade in background
      window.AI_Generate.upgradeCourse(built.course.id, text).catch(function(e){ console.warn("AI upgrade failed, keeping heuristic", e); });
    }
    return built;
  }

  function pickAndImport(fileInputOrFile) {
    // if passed a File, import directly; if input element, read its files
    var file = fileInputOrFile && fileInputOrFile.files ? fileInputOrFile.files[0] : fileInputOrFile;
    return importFile(file);
  }

  return { importFile: importFile, pickAndImport: pickAndImport, buildCourseFromText: buildCourseFromText, extractText: extractText };
})();
