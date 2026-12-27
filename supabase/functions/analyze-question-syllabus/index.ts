import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { requireUser } from "../_shared/auth.ts";
import { isCreditExhausted } from "../_shared/ai-providers.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface SyllabusItem {
  id: string;
  topic_text: string;
}

interface RelevantItem {
  id: string;
  topic_text: string;
  relevance: "high" | "medium" | "low";
  explanation: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const auth = await requireUser(req, corsHeaders);
    if ("response" in auth) return auth.response;

    const { questionText, syllabusItems } = await req.json();

    if (!questionText || typeof questionText !== "string") {
      return new Response(
        JSON.stringify({ error: "Question text is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!syllabusItems || !Array.isArray(syllabusItems) || syllabusItems.length === 0) {
      return new Response(
        JSON.stringify({ error: "Syllabus items are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (
      questionText.length > 20000 ||
      syllabusItems.length > 500 ||
      syllabusItems.some(
        (i: any) => !i || typeof i.id !== "string" || typeof i.topic_text !== "string" || i.topic_text.length > 2000,
      )
    ) {
      return new Response(
        JSON.stringify({ error: "Input too large or malformed" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
    if (!OPENAI_API_KEY) {
      console.error("OPENAI_API_KEY is not configured");
      return new Response(
        JSON.stringify({ error: "AI service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const syllabusFormatted = syllabusItems
      .map((item: SyllabusItem, idx: number) => `${idx + 1}. [ID: ${item.id}] ${item.topic_text}`)
      .join("\n");

    const systemPrompt = `You match a question to the syllabus items needed to answer it. Only use items from the syllabus, with their exact IDs.
Reply with JSON only:
{"relevant_items": [{"id": string, "topic_text": string, "relevance": "high" | "medium" | "low", "explanation": string}], "summary": string, "topics_not_covered": string[]}`;

    const userMessage = `Here is the syllabus:

${syllabusFormatted}

---

Analyze this question and identify which syllabus topics are relevant:

${questionText}`;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-6-luna",
        reasoning_effort: "low",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
      }),
    });

    if (!response.ok) {
      const creditExhausted = await isCreditExhausted(response);
      if (response.status === 429 && !creditExhausted) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402 || creditExhausted) {
        return new Response(
          JSON.stringify({ error: "AI service credits exhausted. Please add funds." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const errorText = await response.text();
      console.error("AI API error:", response.status, errorText);
      return new Response(
        JSON.stringify({ error: "AI service error" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const aiData = await response.json();
    const content = aiData.choices?.[0]?.message?.content || "";

    // Parse the JSON response
    let parsed;
    try {
      // Try to find JSON in the response (handle markdown code blocks)
      const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, content];
      const jsonStr = jsonMatch[1] || content;
      parsed = JSON.parse(jsonStr.trim());
    } catch (parseError) {
      console.error("Failed to parse AI response:", content);
      return new Response(
        JSON.stringify({ 
          error: "Failed to parse AI response",
          relevant_items: [],
          summary: "Could not analyze the question. Please try again.",
          topics_not_covered: []
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate and clean the response
    const validatedResult = {
      relevant_items: Array.isArray(parsed.relevant_items) 
        ? parsed.relevant_items.filter((item: any) => 
            item && typeof item.id === "string" && typeof item.topic_text === "string"
          )
        : [],
      summary: typeof parsed.summary === "string" ? parsed.summary : "Analysis complete.",
      topics_not_covered: Array.isArray(parsed.topics_not_covered) 
        ? parsed.topics_not_covered.filter((t: any) => typeof t === "string")
        : [],
    };

    return new Response(
      JSON.stringify(validatedResult),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("analyze-question-syllabus error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
