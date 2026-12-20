import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Auth } from 'firebase-admin/auth';
import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { getFirestore } from 'firebase-admin/firestore';
import { requireAuth, type AuthenticatedUser } from '../middleware/requireAuth.js';
import { userRateLimit } from '../middleware/userRateLimit.js';
import { matchesGiftPurchase, matchesGiftSend } from '../utils/giftIdempotency.js';
import { broadcastLiveRoomEvent } from '../utils/liveKitHelper.js';

const ids=['gift-rose','gift-finger-heart','gift-coffee','gift-donut','gift-perfume','gift-sunglasses','gift-neon-heart','gift-crown','gift-trophy','gift-car','gift-motorcycle','gift-falcon','gift-yacht','gift-castle','gift-dragon','gift-planet','gift-rocket','gift-phoenix','gift-lion'] as const;
const purchaseSchema=z.object({giftId:z.enum(ids),quantity:z.number().int().min(1).max(100),idempotencyKey:z.string().uuid()});
const sendSchema=z.object({giftId:z.enum(ids),receiverUid:z.string().trim().min(1).max(128),quantity:z.number().int().min(1).max(100),idempotencyKey:z.string().uuid(),streamUid:z.string().trim().min(1).max(64).optional()});
const receiverProfileSchema=z.object({
 username:z.string().trim().min(3).max(30).regex(/^[a-zA-Z0-9._]+$/),
 displayName:z.string().trim().min(1).max(100),
 photoURL:z.string().trim().max(2048).refine(value=>value===''||/^https:\/\//i.test(value)).optional().default(''),
 bio:z.string().trim().max(300).optional().default(''),
 website:z.string().trim().max(255).optional().default(''),
});
const GIFTS={
 'gift-rose':{name:'وردة حمراء',coins:1,xp:1},
 'gift-finger-heart':{name:'قلب بالأصابع',coins:5,xp:5},
 'gift-coffee':{name:'فنجان قهوة',coins:10,xp:10},
 'gift-donut':{name:'دونات سكرية',coins:30,xp:30},
 'gift-perfume':{name:'عطر فاخر',coins:50,xp:50},
 'gift-sunglasses':{name:'نظارات المشاهير',coins:99,xp:99},
 'gift-neon-heart':{name:'قلب نيون مشع',coins:10,xp:10},
 'gift-crown':{name:'تاج الملوك الفخم',coins:99,xp:99},
 'gift-trophy':{name:'كأس الأبطال',coins:299,xp:299},
 'gift-car':{name:'سيارة سوبركار نيون',coins:499,xp:499},
 'gift-motorcycle':{name:'دراجة الرعد',coins:699,xp:699},
 'gift-falcon':{name:'صقر العرب الذهبي',coins:999,xp:999},
 'gift-yacht':{name:'يخت الملوك',coins:1999,xp:1999},
 'gift-castle':{name:'القلعة الملكية',coins:2999,xp:2999},
 'gift-dragon':{name:'التنين الناري',coins:4999,xp:4999},
 'gift-planet':{name:'كوكب نيون',coins:6999,xp:6999},
 'gift-rocket':{name:'صاروخ فضائي خارق',coins:1999,xp:1999},
 'gift-phoenix':{name:'العنقاء الخالدة',coins:14999,xp:14999},
 'gift-lion':{name:'أسد الألماس',coins:19999,xp:19999},
} as const;
function currentUser(res:import('express').Response):AuthenticatedUser{return res.locals.authUser as AuthenticatedUser;}
function level(xp:number):number{return Math.min(50,Math.floor(Math.sqrt(Math.max(0,xp)/100))+1);}

export function createWalletRouter(auth:Auth):Router{
 const router=Router();
 router.use(requireAuth(auth),userRateLimit({scope:'wallet-api',maxRequests:120,windowMs:60_000}));
 const walletApiRateLimit=rateLimit({windowMs:60_000,limit:120,keyGenerator:(_req,res)=>(res.locals.authUser as AuthenticatedUser).uid,standardHeaders:'draft-8',legacyHeaders:false});
 const purchaseRateLimit=rateLimit({windowMs:60_000,limit:10,keyGenerator:(_req,res)=>(res.locals.authUser as AuthenticatedUser).uid,standardHeaders:'draft-8',legacyHeaders:false});
 const sendRateLimit=rateLimit({windowMs:60_000,limit:20,keyGenerator:(_req,res)=>(res.locals.authUser as AuthenticatedUser).uid,standardHeaders:'draft-8',legacyHeaders:false});
 router.get('/',walletApiRateLimit,async(_req,res)=>{try{
  const user=currentUser(res),pool=getPool();
  await pool.query('INSERT INTO wallet_accounts(user_id) SELECT id FROM users WHERE firebase_uid=$1 ON CONFLICT(user_id) DO NOTHING',[user.uid]);
  const r=await pool.query('SELECT wa.coin_balance,wa.diamonds_earned FROM wallet_accounts wa JOIN users u ON u.id=wa.user_id WHERE u.firebase_uid=$1',[user.uid]);
  if(!r.rowCount){res.status(409).json({error:{code:'WALLET_NOT_READY',message:'الحساب غير مسجل في قاعدة بيانات Tokfxe بعد.'}});return;}
  res.json({coinBalance:String(r.rows[0].coin_balance),diamondsEarned:String(r.rows[0].diamonds_earned),currency:'coins'});
 }catch{res.status(500).json({error:{code:'WALLET_UNAVAILABLE',message:'تعذر تحميل المحفظة.'}});}});
 router.get('/transactions',walletApiRateLimit,async(req,res)=>{const limit=Math.min(Math.max(Math.trunc(Number(req.query.limit)||20),1),100),offset=Math.max(Math.trunc(Number(req.query.offset)||0),0);try{
  const user=currentUser(res),r=await getPool().query(
   `SELECT * FROM (
     SELECT wt.id,wt.transaction_type AS type,wt.currency,wt.amount,wt.description,wt.reference_id,wt.created_at
     FROM wallet_transactions wt JOIN users u ON u.id=wt.user_id WHERE u.firebase_uid=$1
     UNION ALL
     SELECT git.id,
       CASE WHEN git.transaction_type='sent' THEN 'sent_gift' ELSE 'received_gift' END AS type,
       'gifts' AS currency,
       CASE WHEN git.transaction_type='sent' THEN -git.quantity ELSE git.quantity END AS amount,
       CASE WHEN git.transaction_type='sent' THEN 'إهداء هدية ' ELSE 'استلام هدية ' END || git.gift_id || ' × ' || git.quantity AS description,
       git.gift_id AS reference_id,git.created_at
     FROM gift_inventory_transactions git JOIN users u ON u.id=git.user_id
     WHERE u.firebase_uid=$1 AND git.transaction_type IN ('sent','received')
   ) history ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3`,
   [user.uid,limit,offset]
  );res.json({transactions:r.rows});
 }catch{res.status(500).json({error:{code:'WALLET_HISTORY_UNAVAILABLE',message:'تعذر تحميل سجل المحفظة.'}});}});
 router.get('/inventory',walletApiRateLimit,async(_req,res)=>{try{
  const user=currentUser(res),r=await getPool().query('SELECT gi.gift_id AS "giftId",gi.quantity FROM gift_inventory gi JOIN users u ON u.id=gi.user_id WHERE u.firebase_uid=$1 AND gi.quantity>0 ORDER BY gi.gift_id',[user.uid]);res.json({items:r.rows.map(x=>({giftId:x.giftId,quantity:String(x.quantity)}))});
 }catch{res.status(500).json({error:{code:'GIFT_INVENTORY_UNAVAILABLE',message:'تعذر تحميل مخزون الهدايا.'}});}});
 router.get('/progress',walletApiRateLimit,async(_req,res)=>{try{
  const user=currentUser(res),r=await getPool().query('SELECT cp.supporter_xp,cp.creator_xp FROM creator_progress cp JOIN users u ON u.id=cp.user_id WHERE u.firebase_uid=$1',[user.uid]);
  const sx=Number(r.rows[0]?.supporter_xp??0),cx=Number(r.rows[0]?.creator_xp??0),sl=level(sx),cl=level(cx);
  res.json({supporterXp:sx,creatorXp:cx,supporterLevel:sl,creatorLevel:cl,supporterNextLevelXp:sl>=50?null:sl*sl*100,creatorNextLevelXp:cl>=50?null:cl*cl*100});
 }catch{res.status(500).json({error:{code:'PROGRESS_UNAVAILABLE',message:'تعذر تحميل مستويات الحساب.'}});}});
 router.get('/progress/:uid',walletApiRateLimit,async(req,res)=>{const targetUid=String(req.params.uid||'').trim();if(!targetUid||targetUid.length>128){res.status(400).json({error:{code:'INVALID_USER_ID',message:'معرّف المستخدم غير صالح.'}});return;}try{
  const r=await getPool().query('SELECT u.id,cp.supporter_xp,cp.creator_xp FROM users u LEFT JOIN creator_progress cp ON cp.user_id=u.id WHERE u.firebase_uid=$1',[targetUid]);
  if(!r.rowCount){res.status(404).json({error:{code:'USER_NOT_FOUND',message:'لم يتم العثور على هذا المستخدم.'}});return;}
  const sx=Number(r.rows[0].supporter_xp??0),cx=Number(r.rows[0].creator_xp??0),sl=level(sx),cl=level(cx);
  res.json({supporterXp:sx,creatorXp:cx,supporterLevel:sl,creatorLevel:cl});
 }catch{res.status(500).json({error:{code:'PROGRESS_UNAVAILABLE',message:'تعذر تحميل مستويات المستخدم.'}});}});
 router.post('/inventory/purchase',walletApiRateLimit,purchaseRateLimit,async(req,res)=>{
  const p=purchaseSchema.safeParse(req.body);if(!p.success){res.status(400).json({error:{code:'INVALID_GIFT_PURCHASE',message:'بيانات شراء الهدية غير صحيحة.'}});return;}
  const user=currentUser(res),{giftId,quantity,idempotencyKey}=p.data,gift=GIFTS[giftId],client=await getPool().connect();
  try{await client.query('BEGIN');
   await client.query('INSERT INTO wallet_accounts(user_id) SELECT id FROM users WHERE firebase_uid=$1 ON CONFLICT(user_id) DO NOTHING',[user.uid]);
   const ar=await client.query('SELECT wa.user_id,wa.coin_balance FROM wallet_accounts wa JOIN users u ON u.id=wa.user_id WHERE u.firebase_uid=$1 FOR UPDATE',[user.uid]);
   if(!ar.rowCount){await client.query('ROLLBACK');res.status(409).json({error:{code:'WALLET_NOT_READY',message:'محفظتك غير جاهزة بعد.'}});return;}
   const uid=ar.rows[0].user_id,dup=await client.query('SELECT gift_id,quantity,transaction_type FROM gift_inventory_transactions WHERE user_id=$1 AND idempotency_key=$2',[uid,idempotencyKey]);
   if(dup.rowCount){
    if(!matchesGiftPurchase(dup.rows[0],giftId,quantity)){await client.query('ROLLBACK');res.status(409).json({error:{code:'IDEMPOTENCY_KEY_REUSED',message:'مفتاح العملية مستخدم لطلب شراء مختلف.'}});return;}
    const inv=await client.query('SELECT quantity FROM gift_inventory WHERE user_id=$1 AND gift_id=$2',[uid,giftId]);await client.query('COMMIT');res.json({purchased:true,duplicate:true,quantity:String(inv.rows[0]?.quantity??0),coinBalance:String(ar.rows[0].coin_balance)});return;
   }
   const cost=gift.coins*quantity,deb=await client.query('UPDATE wallet_accounts SET coin_balance=coin_balance-$1,updated_at=NOW() WHERE user_id=$2 AND coin_balance>=$1 RETURNING coin_balance',[cost,uid]);
   if(!deb.rowCount){await client.query('ROLLBACK');res.status(409).json({error:{code:'INSUFFICIENT_COINS',message:'رصيد العملات غير كافٍ لشراء هذه الهدايا.'}});return;}
   const inv=await client.query('INSERT INTO gift_inventory(user_id,gift_id,quantity) VALUES($1,$2,$3) ON CONFLICT(user_id,gift_id) DO UPDATE SET quantity=gift_inventory.quantity+EXCLUDED.quantity,updated_at=NOW() RETURNING quantity',[uid,giftId,quantity]);
   await client.query("INSERT INTO wallet_transactions(user_id,transaction_type,currency,amount,description,reference_id,idempotency_key) VALUES($1,'purchase','coins',$2,$3,$4,$5)",[uid,-cost,'شراء '+gift.name+' × '+quantity,giftId,idempotencyKey]);
   await client.query("INSERT INTO gift_inventory_transactions(user_id,gift_id,quantity,transaction_type,coins_amount,idempotency_key) VALUES($1,$2,$3,'purchase',$4,$5)",[uid,giftId,quantity,cost,idempotencyKey]);
   await client.query('COMMIT');res.status(201).json({purchased:true,giftId,quantity:String(inv.rows[0].quantity),coinsSpent:cost,coinBalance:String(deb.rows[0].coin_balance)});
  }catch{await client.query('ROLLBACK').catch(()=>undefined);res.status(500).json({error:{code:'GIFT_PURCHASE_FAILED',message:'تعذر شراء الهدية. لم يتم تأكيد الخصم.'}});}finally{client.release();}
 });
 router.post('/inventory/send',walletApiRateLimit,sendRateLimit,async(req,res)=>{
  const p=sendSchema.safeParse(req.body);if(!p.success){res.status(400).json({error:{code:'INVALID_GIFT_SEND',message:'بيانات إرسال الهدية غير صحيحة.'}});return;}
  const sender=currentUser(res),{giftId,receiverUid,quantity,idempotencyKey,streamUid}=p.data;if(sender.uid===receiverUid){res.status(400).json({error:{code:'SELF_GIFT_NOT_ALLOWED',message:'لا يمكنك إرسال هدية إلى نفسك.'}});return;}
  const client=await getPool().connect();
  try{await client.query('BEGIN');
   const receiverExists=await client.query('SELECT id FROM users WHERE firebase_uid=$1',[receiverUid]);
   if(!receiverExists.rowCount){
    try{
     const [firebaseReceiver,profileSnapshot]=await Promise.all([
      auth.getUser(receiverUid),
      getFirestore().collection('users').doc(receiverUid).get(),
     ]);
     const parsedProfile=profileSnapshot.exists?receiverProfileSchema.safeParse(profileSnapshot.data()):null;
     if(!firebaseReceiver.email||!parsedProfile?.success){
      await client.query('ROLLBACK');
      res.status(409).json({error:{code:'USER_NOT_SYNCED',message:'حساب المستلم غير مكتمل أو غير مسجل في Tokfxe.'}});
      return;
     }
     const profile=parsedProfile.data;
     await client.query(
      'INSERT INTO users(firebase_uid,username,username_lowercase,display_name,email,photo_url,bio,website) VALUES($1,$2,LOWER($2),$3,$4,$5,$6,$7) ON CONFLICT(firebase_uid) DO NOTHING',
      [receiverUid,profile.username,profile.displayName,firebaseReceiver.email,profile.photoURL,profile.bio,profile.website],
     );
    }catch{
     await client.query('ROLLBACK');
     res.status(409).json({error:{code:'USER_NOT_SYNCED',message:'تعذرت مزامنة حساب المستلم. تأكد من أن ملفه الشخصي مكتمل.'}});
     return;
    }
   }
   const ur=await client.query('SELECT id,firebase_uid,display_name,username,photo_url FROM users WHERE firebase_uid=ANY($1::varchar[]) ORDER BY id FOR UPDATE',[[sender.uid,receiverUid]]);
   const sr=ur.rows.find(x=>x.firebase_uid===sender.uid),rr=ur.rows.find(x=>x.firebase_uid===receiverUid);
   if(!sr||!rr){await client.query('ROLLBACK');res.status(409).json({error:{code:'USER_NOT_SYNCED',message:'يجب مزامنة حسابَي المرسل والمستلم مع خادم Tokfxe أولاً.'}});return;}
   const dup=await client.query('SELECT gift_id,quantity,transaction_type,counterparty_user_id FROM gift_inventory_transactions WHERE user_id=$1 AND idempotency_key=$2',[sr.id,idempotencyKey]);
   if(dup.rowCount){
    if(!matchesGiftSend(dup.rows[0],giftId,quantity,rr.id)){await client.query('ROLLBACK');res.status(409).json({error:{code:'IDEMPOTENCY_KEY_REUSED',message:'مفتاح العملية مستخدم لطلب إرسال هدية مختلف.'}});return;}
    const inv=await client.query('SELECT quantity FROM gift_inventory WHERE user_id=$1 AND gift_id=$2',[sr.id,giftId]);await client.query('COMMIT');res.json({sent:true,duplicate:true,remainingQuantity:String(inv.rows[0]?.quantity??0)});return;
   }
   let liveStreamInfo:{id:number;roomName:string;diamondsCount:number;commentRow:Record<string,unknown>|null}|null=null;
   if(streamUid){
    const streamRes=await client.query("SELECT id,host_id,room_name,status,allow_gifts FROM live_streams WHERE stream_uid=$1 FOR UPDATE",[streamUid]);
    if(!streamRes.rowCount||streamRes.rows[0].status!=='live'){await client.query('ROLLBACK');res.status(404).json({error:{code:'STREAM_NOT_LIVE',message:'البث المباشر غير نشط حالياً.'}});return;}
    if(!streamRes.rows[0].allow_gifts){await client.query('ROLLBACK');res.status(403).json({error:{code:'GIFTS_DISABLED',message:'المضيف أوقف الهدايا في هذا البث.'}});return;}
    const banCheck=await client.query('SELECT 1 FROM live_stream_bans WHERE stream_id=$1 AND user_id=$2',[streamRes.rows[0].id,sr.id]);
    if(banCheck.rowCount){await client.query('ROLLBACK');res.status(403).json({error:{code:'LIVE_GIFT_BANNED',message:'لا يمكن للحسابات المحظورة إرسال هدايا في هذا البث.'}});return;}
    const isHostReceiver=Number(streamRes.rows[0].host_id)===Number(rr.id);
    if(!isHostReceiver){
     const guestCheck=await client.query("SELECT 1 FROM live_stream_guests WHERE stream_id=$1 AND user_id=$2 AND status='accepted'",[streamRes.rows[0].id,rr.id]);
     if(!guestCheck.rowCount){await client.query('ROLLBACK');res.status(400).json({error:{code:'INVALID_STREAM_RECEIVER',message:'المستلم ليس مضيفاً أو ضيفاً في هذا البث.'}});return;}
    }
    liveStreamInfo={id:Number(streamRes.rows[0].id),roomName:String(streamRes.rows[0].room_name),diamondsCount:0,commentRow:null};
   }
   const stock=await client.query('SELECT quantity FROM gift_inventory WHERE user_id=$1 AND gift_id=$2 FOR UPDATE',[sr.id,giftId]);
   if(!stock.rowCount||Number(stock.rows[0].quantity)<quantity){await client.query('ROLLBACK');res.status(409).json({error:{code:'INSUFFICIENT_GIFT_STOCK',message:'لا تملك عدداً كافياً من هذه الهدية في مخزونك.'}});return;}
   await client.query('UPDATE gift_inventory SET quantity=quantity-$1,updated_at=NOW() WHERE user_id=$2 AND gift_id=$3',[quantity,sr.id,giftId]);
   await client.query('INSERT INTO gift_inventory(user_id,gift_id,quantity) VALUES($1,$2,$3) ON CONFLICT(user_id,gift_id) DO UPDATE SET quantity=gift_inventory.quantity+EXCLUDED.quantity,updated_at=NOW()',[rr.id,giftId,quantity]);
   await client.query('INSERT INTO creator_progress(user_id) VALUES($1),($2) ON CONFLICT(user_id) DO NOTHING',[sr.id,rr.id]);
   const xp=GIFTS[giftId].xp*quantity;
   // Both account rows are already locked in ascending ID order above. Check
   // either direction while holding those locks so reciprocal daily gifts
   // cannot award fresh XP to the same pair in the opposite direction.
   const pairAward=await client.query(
    `SELECT 1 FROM gift_progress_awards
     WHERE ((sender_user_id=$1 AND receiver_user_id=$2)
         OR (sender_user_id=$2 AND receiver_user_id=$1))
     LIMIT 1`,
    [sr.id,rr.id],
   );
   const award=pairAward.rowCount
    ? {rows:[] as Array<{sender_user_id:number}>}
    : await client.query(
       'INSERT INTO gift_progress_awards(sender_user_id,receiver_user_id,award_date,supporter_xp,creator_xp) VALUES($1,$2,CURRENT_DATE,$3,$3) ON CONFLICT(sender_user_id,receiver_user_id,award_date) DO NOTHING RETURNING sender_user_id',
       [sr.id,rr.id,xp],
      );
   const progressAwarded=award.rows.length>0;
   if(progressAwarded){
    await client.query('UPDATE creator_progress SET supporter_xp=supporter_xp+$1,updated_at=NOW() WHERE user_id=$2',[xp,sr.id]);
    await client.query('UPDATE creator_progress SET creator_xp=creator_xp+$1,updated_at=NOW() WHERE user_id=$2',[xp,rr.id]);
   }
   await client.query("INSERT INTO gift_inventory_transactions(user_id,counterparty_user_id,gift_id,quantity,transaction_type,coins_amount,idempotency_key) VALUES($1,$2,$3,$4,'sent',0,$5),($2,$1,$3,$4,'received',0,NULL)",[sr.id,rr.id,giftId,quantity,idempotencyKey]);
   if(liveStreamInfo){
    const diamondsDelta=GIFTS[giftId].coins*quantity;
    const updatedStream=await client.query('UPDATE live_streams SET diamonds_count=diamonds_count+$1 WHERE id=$2 RETURNING diamonds_count',[diamondsDelta,liveStreamInfo.id]);
    liveStreamInfo.diamondsCount=Number(updatedStream.rows[0]?.diamonds_count??0);
    const giftText=`أرسل ${GIFTS[giftId].name} × ${quantity}`;
    const giftComment=await client.query(
     'INSERT INTO live_stream_comments(stream_id,user_id,text,is_gift,gift_id) VALUES($1,$2,$3,TRUE,$4) RETURNING id,text,created_at,is_pinned,is_gift,gift_id',
     [liveStreamInfo.id,sr.id,giftText,giftId],
    );
    liveStreamInfo.commentRow={
     ...giftComment.rows[0],
     user_uid:sender.uid,
     username:sr.username,
     display_name:sr.display_name||sr.username,
     photo_url:sr.photo_url||null,
     is_host:false,
    };
   }
   const left=Number(stock.rows[0].quantity)-quantity,pr=await client.query('SELECT supporter_xp,creator_xp FROM creator_progress WHERE user_id=$1',[sr.id]);
   await client.query('COMMIT');
   if(liveStreamInfo&&streamUid){
    await broadcastLiveRoomEvent(liveStreamInfo.roomName,'tokfxe_gift',{
     streamUid,
     giftId,
     quantity,
     senderUid:sender.uid,
     senderName:sr.display_name||sr.username,
     senderAvatar:sr.photo_url||'',
     receiverUid,
     diamondsCount:liveStreamInfo.diamondsCount,
     comment:liveStreamInfo.commentRow,
    });
   }
   let notificationCreated=false;
   try{
    await getFirestore().collection('notifications').add({
     recipientId:receiverUid,
     actorId:sender.uid,
     actorName:sr.display_name,
     actorUsername:sr.username,
     actorAvatar:sr.photo_url||'',
     type:'gift',
     text:'أرسل لك '+GIFTS[giftId].name+' × '+quantity+' كهدية.',
     time:new Date().toISOString(),
     createdAt:new Date().toISOString(),
     isRead:false,
     giftId,
     quantity,
    });
    notificationCreated=true;
   }catch{/* Gift transfer is committed; a notification failure must not undo or misreport it. */}
   res.status(201).json({sent:true,giftId,quantity,remainingQuantity:String(left),supporterXp:String(pr.rows[0].supporter_xp),progressAwarded,xpAwarded:progressAwarded?xp:0,notificationCreated,streamDiamondsCount:liveStreamInfo?.diamondsCount});
  }catch{await client.query('ROLLBACK').catch(()=>undefined);res.status(500).json({error:{code:'GIFT_SEND_FAILED',message:'تعذر نقل الهدية. لم يتم تأكيد العملية.'}});}finally{client.release();}
 });
 return router;
}