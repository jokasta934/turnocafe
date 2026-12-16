import {betterAuth} from 'better-auth';

export function createAtempoAuth(env,sendResetPassword){
 if(typeof env.BETTER_AUTH_SECRET!=='string'||env.BETTER_AUTH_SECRET.length<32)throw Error('Falta la configuración privada de acceso.');
 return betterAuth({
  appName:'Atempo',secret:env.BETTER_AUTH_SECRET,baseURL:env.APP_ORIGIN,
  database:env.AUTH_DB??env.DB,telemetry:{enabled:false},
  user:{modelName:'at_user'},account:{modelName:'at_account',accountLinking:{enabled:false}},
  session:{modelName:'at_session',expiresIn:7*86400,updateAge:86400,cookieCache:{enabled:false}},
  verification:{modelName:'at_verification'},
  emailAndPassword:{enabled:true,autoSignIn:false,minPasswordLength:12,maxPasswordLength:128,revokeSessionsOnPasswordReset:true,onPasswordReset:async({user})=>{await env.DB.prepare('DELETE FROM tc_push_subscriptions WHERE owner_id=?').bind('atempo:'+user.id).run();},...(sendResetPassword?{sendResetPassword}:{})},
  advanced:{useSecureCookies:!env.AUTH_LOCAL,cookiePrefix:'atempo',defaultCookieAttributes:{httpOnly:true,sameSite:'strict',path:'/'},ipAddress:{ipAddressHeaders:['cf-connecting-ip']}},
  rateLimit:{enabled:true,storage:'database',modelName:'at_rate_limit',window:60,max:10},
  trustedOrigins:[env.APP_ORIGIN]
 });
}
