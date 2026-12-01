import MyMealsLibrary from '@/components/profile/MyMealsLibrary';
import {getRemoteMealLibrary} from '@/lib/meal-template-actions';
import {emptyMealLibrary} from '@/lib/meal-planning';

export default async function MyMealsPage(){
 const remote=await getRemoteMealLibrary();
 return <MyMealsLibrary initialLibrary={remote?.library??emptyMealLibrary()}/>;
}
