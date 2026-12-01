"use server";
import {prisma} from './prisma';
import {requireBuildAccess} from './build-access';
import {lockBuild} from './build-history';
import {parseDates} from './trip-planner';
import {getDateRange} from './trip';
import {planTripDateChange} from './trip-date-change';

/** Read-only preview. The confirmation is bound to this exact persisted snapshot
 * and destination range; saveTripDetails recomputes it under the mutation lock. */
export async function previewTripDateChange(buildId:string,start:string,end:string){
 const access=await requireBuildAccess(buildId);
 const dates=parseDates(start,end);
 const range=dates.startDate&&dates.endDate?getDateRange(dates.startDate,dates.endDate):[];
 return prisma.$transaction(async tx=>{
   await lockBuild(tx,buildId);
   const build=await tx.build.findUnique({where:{id:buildId,userId:access.userId},select:{routeWaypoints:true,tripLogistics:true,days:true}});
   if(!build)throw Error('Trip not found.');
   return planTripDateChange(build,range).impact;
 });
}
