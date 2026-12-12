import worker from "../../worker.mjs";
export const config={path:["/oauth/capabilities","/oauth/start","/oauth/callback","/oauth/finish","/oauth/exchange","/oauth/refresh"],rateLimit:{windowLimit:90,windowSize:60,aggregateBy:["ip","domain"]}};
export default (request)=>worker.fetch(request,{
  TESTBIND_ORIGIN:process.env.TESTBIND_ORIGIN,
  TESTBIND_CHROMIUM_STORE_RETURN:process.env.TESTBIND_CHROMIUM_STORE_RETURN,
  GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET:process.env.GOOGLE_CLIENT_SECRET,
  TESTBIND_STATE_KEY:process.env.TESTBIND_STATE_KEY,
});
