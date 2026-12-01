'use server';
import {currentBuildUserId} from '@/lib/build-access';
import {revalidatePath} from 'next/cache';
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

/** Account-level My Meals mutations; retry optimistic revision conflicts without
 * overwriting unrelated recipes saved in another tab/device. */
import type {MealRecipe} from '@/lib/meal-planning';

async function mutateAccountMeals(change:(current:MealLibrary)=>MealLibrary):Promise<RemoteMealLibrary>{
 for(let attempt=0;attempt<4;attempt++){
  const current=await getRemoteMealLibrary();
  if(!current)throw Error('Sign in to manage My Meals.');
  const updated=validateMealLibrary(change(current.library));
  try{
   const saved=await putRemoteMealLibrary(JSON.stringify(updated),current.revision);
   revalidatePath('/profile/meals');
   return saved;
  }
  catch(error){
   if(!(error instanceof Error)||!error.message.includes('changed on another device')||attempt===3)throw error;
  }
 }
 throw Error('Could not save your meals. Please retry.');
}

export async function saveMyMeal(recipe:MealRecipe):Promise<RemoteMealLibrary>{
 const valid=validateMealLibrary({version:1,recipes:[recipe]}).recipes[0];
 return mutateAccountMeals(current=>{
  const exists=current.recipes.some(row=>row.id===valid.id);
  if(!exists&&current.recipes.length>=80)throw Error('My Meals is full (80 recipes).');
  return {version:1,recipes:exists?current.recipes.map(row=>row.id===valid.id?valid:row):[...current.recipes,valid]};
 });
}

export async function deleteMyMeal(id:string):Promise<RemoteMealLibrary>{
 if(typeof id!=='string'||!id||id.length>100)throw Error('Invalid meal ID.');
 return mutateAccountMeals(current=>({version:1,recipes:current.recipes.filter(row=>row.id!==id)}));
}

/** Used for older browser-only templates and JSON import, retaining account entries. */
export async function importMyMeals(raw:string):Promise<{remote:RemoteMealLibrary;added:number}>{
 if(typeof raw!=='string'||raw.length>300000)throw Error('My Meals import is too large.');
 const incoming=validateMealLibrary(JSON.parse(raw));
 let added=0;
 const remote=await mutateAccountMeals(current=>{
  const ids=new Set(current.recipes.map(row=>row.id));
  const fresh=incoming.recipes.filter(row=>!ids.has(row.id)).slice(0,Math.max(0,80-current.recipes.length));
  added=fresh.length;
  return {version:1,recipes:[...current.recipes,...fresh]};
 });
 return {remote,added};
}
