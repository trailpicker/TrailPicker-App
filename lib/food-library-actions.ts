"use server";

import { currentBuildUserId } from "@/lib/build-access";
import { prisma } from "@/lib/prisma";
import { emptyFoodLibrary, readFoodLibraryJSON, type FoodLibrary } from "@/lib/food-library";

export type RemoteFoodLibrary = { library: FoodLibrary; revision: number };

/** Null means guest. Never expose an account's library through a build/guest token. */
export async function getRemoteFoodLibrary(): Promise<RemoteFoodLibrary|null> {
  const userId = await currentBuildUserId();
  if (!userId) return null;
  const row = await prisma.foodLibraryRecord.findUnique({where:{userId},select:{data:true,revision:true}});
  if(!row) return {library:emptyFoodLibrary(),revision:0};
  const library=readFoodLibraryJSON(JSON.stringify(row.data));
  return {library,revision:row.revision};
}

/** Compare-and-swap prevents two devices from silently overwriting one another. */
export async function putRemoteFoodLibrary(json:string,expectedRevision:number):Promise<RemoteFoodLibrary> {
  const userId=await currentBuildUserId();
  if(!userId) throw Error('Sign in to sync your food library.');
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0) throw Error('Invalid library revision.');
  if(typeof json!=='string' || json.length>500000) throw Error('Food library is too large.');
  const library=readFoodLibraryJSON(json);
  const data=JSON.parse(JSON.stringify(library));
  if(expectedRevision===0){
    const existing=await prisma.foodLibraryRecord.findUnique({where:{userId},select:{revision:true}});
    if(existing) throw Error('Library changed on another device. Review the latest library before saving.');
    try {
      const row=await prisma.foodLibraryRecord.create({data:{userId,data,revision:1},select:{revision:true}});
      return {library,revision:row.revision};
    } catch(error) {
      // Only a unique constraint collision is evidence of a concurrent create.
      if (error && typeof error==='object' && 'code' in error && error.code==='P2002')
        throw Error('Another device created the library first. Refresh and merge before saving.');
      throw error;
    }
  }
  const updated=await prisma.foodLibraryRecord.updateMany({
    where:{userId,revision:expectedRevision},
    data:{data,revision:{increment:1}},
  });
  if(updated.count!==1) throw Error('Library changed on another device. Your unsaved changes are intact. Export a backup, then reload or merge the cloud version.');
  return {library,revision:expectedRevision+1};
}
