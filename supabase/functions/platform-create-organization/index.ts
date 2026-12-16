import { createClient } from "npm:@supabase/supabase-js@2";
const plans=new Set(["demo","trial","professional","enterprise","internal"]);
function key(map:string,single:string,legacy:string){const raw=Deno.env.get(map);if(raw){const parsed=JSON.parse(raw);if(typeof parsed.default==="string"&&parsed.default)return parsed.default}return Deno.env.get(single)||Deno.env.get(legacy)||"";}
Deno.serve(async(request:Request)=>{
 const origin=request.headers.get("Origin");const allowed=new Set((Deno.env.get("ALLOWED_ORIGINS")||"").split(",").map(x=>x.trim()).filter(Boolean));
 const headers=new Headers({"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"});
 if(origin&&allowed.has(origin)){headers.set("Access-Control-Allow-Origin",origin);headers.set("Access-Control-Allow-Headers","authorization, apikey, x-client-info, content-type, x-supabase-api-version");headers.set("Access-Control-Allow-Methods","POST, OPTIONS")}
 const response=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
 if(!allowed.size||(origin&&!allowed.has(origin)))return response(403,{error:"Origin tidak diizinkan"});
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(request.method!=="POST")return response(405,{error:"Gunakan POST"});
 if(!request.headers.get("Content-Type")?.toLowerCase().includes("application/json"))return response(415,{error:"Gunakan JSON"});
 const token=request.headers.get("Authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];if(!token)return response(401,{error:"Sesi diperlukan"});
 let createdId:string|undefined;
 try{
  const url=Deno.env.get("SUPABASE_URL")||"",pub=key("SUPABASE_PUBLISHABLE_KEYS","SUPABASE_PUBLISHABLE_KEY","SUPABASE_ANON_KEY"),secret=key("SUPABASE_SECRET_KEYS","SUPABASE_SECRET_KEY","SUPABASE_SERVICE_ROLE_KEY");if(!url||!pub||!secret)return response(503,{error:"Konfigurasi server belum siap"});
  const session=createClient(url,pub,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const auth=await session.auth.getUser(token);if(auth.error||!auth.data.user)return response(401,{error:"Sesi tidak valid"});
  const state=await session.rpc("satria_platform_can_access");if(state.error||state.data!==true)return response(403,{error:"Akses platform ditolak"});
  if(Number(request.headers.get("Content-Length")||0)>8192)return response(413,{error:"Permintaan terlalu besar"});
  // Read at most 8 KiB, including chunked requests.
  const reader=request.body?.getReader();if(!reader)return response(400,{error:"Isi diperlukan"});let size=0;const decoder=new TextDecoder();let raw="";for(;;){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>8192){await reader.cancel();return response(413,{error:"Permintaan terlalu besar"})}raw+=decoder.decode(item.value,{stream:true})}raw+=decoder.decode();
  let b;try{b=JSON.parse(raw)}catch{return response(400,{error:"JSON tidak valid"})};if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(x=>!["name","plan","expires_on","email","password"].includes(x)))return response(400,{error:"Format permintaan tidak valid"});
  const name=typeof b.name==="string"?b.name.trim():"",email=typeof b.email==="string"?b.email.trim().toLowerCase():"",password=typeof b.password==="string"?b.password:"",plan=b.plan,expires=b.expires_on;
  if(!name||name.length>160||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12||password.length>128||!plans.has(plan)||(expires!==null&&(typeof expires!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(expires)||!Number.isFinite(Date.parse(expires))||new Date(expires).toISOString().slice(0,10)!==expires)))return response(400,{error:"Periksa nama, email, kata sandi, lisensi, dan tanggal"});
  const limit=await session.rpc("satria_platform_consume_provision_slot");if(limit.error)return response(403,{error:"Akses platform atau kontrol laju belum siap"});if(limit.data!==true)return response(429,{error:"Batas pembuatan organisasi tercapai"});
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const created=await admin.auth.admin.createUser({email,password,email_confirm:true});if(created.error||!created.data.user)return response(409,{error:"Akun tidak dapat dibuat. Periksa email unik dan aturan Auth."});createdId=created.data.user.id;
  // Caller-scoped RPC rechecks platform authorization; transaction creates organization, membership, license, audit together.
  const provision=await session.rpc("satria_platform_provision",{p_name:name,p_admin:createdId,p_plan:plan,p_expires:expires});
  if(provision.error||typeof provision.data!=="string")return response(409,{error:"Akun Auth dibuat, tetapi organisasi belum terkonfirmasi. Muat ulang dan periksa organisasi sebelum mencoba lagi dengan UUID akun yang sudah ada.",auth_user_id:createdId});
  return response(200,{ok:true,organization_id:provision.data,auth_user_id:createdId});
 }catch{return response(503,{error:"Permintaan belum terkonfirmasi. Periksa Auth dan daftar organisasi sebelum mengulang.",...(createdId?{auth_user_id:createdId}:{})})}
});
