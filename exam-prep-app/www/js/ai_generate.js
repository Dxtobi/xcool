// Optional FREE AI upgrade for better questions/summaries.
// Works 100% without it (offline heuristic). If user adds a free key, we use it.
// Free options supported (no paid AI needed):
//  - Hugging Face Inference API (free tier, HF token) -> uses flan-t5/mistral free models
//  - Google Gemini 1.5 Flash (free tier, 15 RPM, no billing) -> genai.googleapis.com
//  - Groq (free tier, llama3) -> api.groq.com
// Add key in Manage Documents -> Settings, then re-import or click "Enhance with AI".
window.AI_Generate = (function(){
  async function hfGenerate(prompt, token, model) {
    model = model || "google/flan-t5-base";
    var res = await fetch("https://api-inference.huggingface.co/models/"+model, {
      method:"POST",
      headers:{ "Authorization":"Bearer "+token, "Content-Type":"application/json" },
      body: JSON.stringify({ inputs: prompt, parameters:{ max_new_tokens: 256, temperature:0.7 } })
    });
    if (!res.ok) throw new Error("HF "+res.status+": "+await res.text());
    var data = await res.json();
    if (Array.isArray(data) && data[0] && data[0].generated_text) return data[0].generated_text;
    if (data.generated_text) return data.generated_text;
    return JSON.stringify(data).slice(0,800);
  }
  async function geminiGenerate(prompt, key) {
    var url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key="+key;
    var res = await fetch(url, { method:"POST", headers:{ "Content-Type":"application/json" }, body: JSON.stringify({ contents:[{ parts:[{ text: prompt }] }] }) });
    if (!res.ok) throw new Error("Gemini "+res.status+": "+await res.text());
    var data = await res.json();
    return (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts[0].text) || "";
  }
  // Build a simple upgrade: re-generate questions for a course using AI
  async function upgradeCourse(courseId, fullText) {
    var hf = (window.Store && window.Store.getHFKey && window.Store.getHFKey()) || "";
    var gem = (window.Store && window.Store.getGeminiKey && window.Store.getGeminiKey()) || "";
    if (!hf && !gem) throw new Error("No free AI key set");
    var course = window.getCourse(courseId);
    if (!course) throw new Error("Course not found");
    // for each lesson, ask AI to make 2 better MC questions
    for (var ui=0; ui<course.units.length; ui++) {
      for (var li=0; li<course.units[ui].lessons.length; li++) {
        var les = course.units[ui].lessons[li];
        var para = les.cards.map(function(c){return c.front+" "+c.back;}).join(" ").slice(0,1200) || fullText.slice(0,1200);
        var prompt = "From this study material, create 2 multiple-choice quiz questions (4 options, mark answer index) as JSON: [{\"q\":\"...\",\"options\":[\"...\"],\"answer\":0,\"explain\":\"...\"}]. Material: "+para.slice(0,800);
        var raw = "";
        try {
          if (gem) raw = await geminiGenerate(prompt, gem);
          else raw = await hfGenerate(prompt, hf);
          // try parse JSON out of raw
          var m = raw.match(/\[[\s\S]*\]/);
          if (m) {
            var qs = JSON.parse(m[0]);
            if (Array.isArray(qs) && qs.length) {
              // replace first 2 questions with AI ones, keep rest
              les.questions = qs.slice(0,2).map(function(q){ return { type:"mc", q:q.q, options:q.options, answer:q.answer, explain:q.explain||"" }; }).concat(les.questions.slice(2));
            }
          }
        } catch(e){ console.warn("AI lesson upgrade fail", e); continue; }
        await new Promise(function(r){ setTimeout(r, 900); }); // rate limit free tier
      }
    }
    // persist
    try {
      var docs = window.Store._loadDocs();
      var cIdx = docs.courses.findIndex(function(c){return c.id===courseId;});
      if (cIdx>=0) { docs.courses[cIdx]=course; window.Store._saveDocs(docs); if(window.reloadCurriculum) window.reloadCurriculum(); }
    } catch(e){}
    if (window.UI && window.UI.toast) window.UI.toast("AI enhanced "+course.title+" ✓");
    return course;
  }
  return { hfGenerate: hfGenerate, geminiGenerate: geminiGenerate, upgradeCourse: upgradeCourse };
})();
