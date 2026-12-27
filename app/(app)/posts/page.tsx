import { MyPosts } from "@/components/MyPosts";
import { SamplePosts } from "@/components/SamplePosts";
import { loadPosts } from "@/lib/workspace";

export default async function Posts() {
  const posts = await loadPosts();
  return posts ? <MyPosts posts={posts} /> : <SamplePosts />;
}
