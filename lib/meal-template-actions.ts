'use server';
import {currentBuildUserId} from '@/lib/build-access';
import {prisma} from '@/lib/prisma';
import {emptyMealLibrary,validateMealLibrary,type MealLibrary} from '@/lib/meal-planning';
export type RemoteMealLibrary={library:MealLibrary;revision:number};
export async function getRemoteMealLibrary():Promise<RemoteMealLibrary|null>{
 const userId=await currentBuildUserId();if(!userId)return null;
 const row=await prisma.mealTemplateRecord.findUnique({where:{userId},select:{data:true,revision:true}});
 return row?{library:validateMealLibrary(row.data),revision:row.revision}:{library:emptyMealLibrary(),revision:0};
}
export async function putRemoteMealLibrary(json:string,expectedRevision:number):Promise<RemoteMealLibrary>{
 const userId=await currentBuildUserId();if(!userId)throw Error('Sign in to sync meal templates.');
 if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('Invalid template revision.');
 if(typeof json!=='string'||json.length>300000)throw Error('Meal templates are too large.');
 const library=validateMealLibrary(JSON.parse(json));
 if(expectedRevision===0){
  try{
   const row=await prisma.mealTemplateRecord.create({data:{userId,data:JSON.parse(JSON.stringify(library)),revision:1},select:{revision:true}});
   return {library,revision:row.revision};
  }catch(error){if(error&&typeof error==='object'&&'code'in error&&error.code==='P2002')throw Error('Meal templates changed on another device. Refresh and merge.');throw error;}
 }
 const updated=await prisma.mealTemplateRecord.updateMany({where:{userId,revision:expectedRevision},data:{data:JSON.parse(JSON.stringify(library)),revision:{increment:1}}});
 if(updated.count!==1)throw Error('Meal templates changed on another device. Export a backup, then reload or merge.');
 return {library,revision:expectedRevision+1};
}
