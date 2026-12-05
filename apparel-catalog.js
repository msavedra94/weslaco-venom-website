const CATALOG = [
  ["signature","Signature Back Print","Crewnecks","Black",35,40],
  ["classic-white-crew","Classic Football","Crewnecks","White",35,40],
  ["classic-black-hood","Classic Football","Hoodies","Black",40,45],
  ["classic-black-crew","Classic Football","Crewnecks","Black",35,40],
  ["classic-white-hood","Classic Football","Hoodies","White",40,45],
  ["classic-white-tee","Classic Football","T-shirts","White",25,25],
  ["classic-black-tee","Classic Football","T-shirts","Black",25,25],
  ["varsity-crew","Vintage Varsity","Crewnecks","Purple",35,40],
  ["varsity-tee","Vintage Varsity","T-shirts","Purple",25,25],
  ["varsity-hood","Vintage Varsity","Hoodies","Purple",40,45],
  ["heritage-crew","Heritage","Crewnecks","Cream",35,40],
  ["heritage-hood","Heritage","Hoodies","Cream",40,45],
  ["heritage-tee","Heritage","T-shirts","Cream",25,25]
].map(([id,name,kind,color,youth,adult])=>({
  id,
  name,
  kind,
  color,
  youth,
  adult,
  image:"assets/apparel/"+id+".webp"
}));
