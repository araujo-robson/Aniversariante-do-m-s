import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { editImage, GatewayError } from "npm:@lovable.dev/ai-gateway@0.1.21";
import type {} from "../_shared/ai-gateway/models.d.ts";
import { z } from "npm:zod@3";

const Body = z.object({ image_base64: z.string().min(20).max(20_000_000) });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);

    const m = parsed.data.image_base64.match(/^data:(image\/[^;]+);base64,/);
    const mime = m?.[1] ?? "image/png";
    const raw = parsed.data.image_base64.replace(/^data:image\/[^;]+;base64,/, "");
    const bin = atob(raw);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const result = await editImage({
      model: "openai/gpt-image-2.5-sunburst",
      image: new Blob([bytes], { type: mime }),
      prompt:
        "Remove the background completely, leaving only the person (subject) with a fully transparent background. Keep the person exactly as they are: same face, hair, clothes, pose, colors and framing. Do not add, alter or stylize anything.",
      background: "transparent",
      output_format: "png",
      size: "auto",
      quality: "medium",
    });

    const b64 = result.data?.[0]?.b64_json;
    if (!b64) return json({ error: "Nenhuma imagem retornada" }, 502);
    return json({ result: `data:image/png;base64,${b64}` });
  } catch (error) {
    if (error instanceof GatewayError) {
      console.error("gateway error", error.code, error.httpStatus, error.message);
      const status = error.httpStatus === 402 ? 402 : error.httpStatus === 429 ? 429 : 500;
      return json({ error: error.message }, status);
    }
    console.error(error);
    return json({ error: error instanceof Error ? error.message : "Unknown error" }, 500);
  }
});
