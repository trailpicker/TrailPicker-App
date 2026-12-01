import MyFoodsLibrary from '@/components/profile/MyFoodsLibrary';
import { getRemoteFoodLibrary } from '@/lib/food-library-actions';

export default async function MyFoodsPage(){
  const remote=await getRemoteFoodLibrary();
  if(!remote)return <p>Sign in to manage My Foods.</p>;
  return <MyFoodsLibrary initial={remote}/>;
}
