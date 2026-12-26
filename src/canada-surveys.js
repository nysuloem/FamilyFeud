// Original synthetic home-game survey estimates, not real polling.
const make = (question, words, scores) => ({question,answers:words.split('|').map((entry,i)=>{
  const [text,...aliases]=entry.split('~');return {text:text.toUpperCase(),points:scores[i],aliases:[text,...aliases]};
})});
const distributions={7:[29,22,17,12,9,7,4],6:[32,24,17,12,9,6],5:[34,25,18,13,10],4:[40,29,19,12],1:[61]};
function q(question,words){return make(question,words,distributions[words.split('|').length]);}
function game(id,rounds,suddenDeath,fastMoney){return {id,source:'Original synthetic Canadian home-game surveys',rounds,suddenDeath,fastMoney};}
const canadaSeeds=[
game('canada-original-001',[
q('Name something Canadians keep in the car during a snowy winter.','Snow brush~ice scraper~brush|Winter boots~boots|Blanket|Shovel|Gloves~mittens|Jumper cables~booster cables|Road salt~salt~sand'),
q('Name a food you might order at a Canadian chip truck.','Poutine~fries with gravy and cheese|Fries~chips|Hot dog~hotdog|Hamburger~burger|Onion rings|Fish and chips~fish'),
q('Name something you might see at a Canadian cottage.','Lake~water|Canoe~kayak|Dock|Campfire~fire pit|Mosquitoes~bugs'),
q('Name a reason a Canadian might wear a toque.','Cold weather~winter~cold|Playing hockey~hockey|Bad hair day~messy hair|Fashion~style')
],q('Name an animal associated with the Canadian nickel.','Beaver'),[
q('Name a Canadian comfort food you crave on a cold day.','Poutine|Soup~stew|Mac and cheese~macaroni|Tourtiere~meat pie|Chili'),
q('Name something you bring to an outdoor Canadian hockey rink.','Skates~ice skates|Hockey stick~stick|Puck|Helmet|Gloves~mittens'),
q('Name a place in Canada someone might visit to see mountains.','Banff|Jasper|Whistler|Lake Louise|Canmore'),
q('Name something Canadians do on Canada Day.','Fireworks|Barbecue~bbq|Parade|Wear red~wear red and white|Have a picnic~picnic'),
q('Name a topping Canadians put on pancakes.','Maple syrup~syrup|Butter|Berries~fruit|Whipped cream|Chocolate chips')
]),
game('canada-original-002',[
q('Name something people buy for a Canadian Thanksgiving dinner.','Turkey|Potatoes~mashed potatoes|Pumpkin pie|Stuffing~dressing|Cranberries~cranberry sauce|Gravy|Squash'),
q('Name a Canadian city where you would take a visiting relative.','Toronto|Vancouver|Montreal|Ottawa|Quebec City|Calgary'),
q('Name an activity at a Canadian winter festival.','Ice skating~skating|Sledding~tobogganing|Ice sculptures|Snowshoeing|Skiing'),
q('Name something Canadians complain about during spring.','Slush~melting snow|Potholes|Rain|Allergies~pollen')
],q('Name a flavour associated with a sugar shack.','Maple~maple syrup'),[
q('Name a Canadian coin people might find in a coat pocket.','Loonie~one dollar|Toonie~two dollars|Quarter~25 cents|Dime~10 cents|Nickel~5 cents'),
q('Name a snack you might take on a long Canadian road trip.','Chips~potato chips|Coffee|Chocolate|Donuts~doughnuts|Granola bar'),
q('Name something a Canadian gardener protects from frost.','Tomatoes|Flowers|Peppers|Herbs|Lettuce'),
q('Name a Canadian animal you would not want in your campsite.','Bear|Moose|Raccoon|Skunk|Wolf'),
q('Name something people wear to cheer for Canada at the Olympics.','Jersey|Red shirt~red clothing|Maple leaf pin~pin|Scarf|Hat~cap')
]),
game('canada-original-003',[
q('Name something sold at a Canadian fall fair.','Pie|Apple cider~cider|Caramel apples|Crafts|Popcorn|Jam|Pumpkins'),
q('Name an item Canadians take on a summer lake trip.','Sunscreen|Swimsuit~bathing suit|Towel|Life jacket~pfd|Cooler|Bug spray~insect repellent'),
q('Name something Canadians associate with their neighbourhood skating rink.','Hockey|Skates|Zamboni|Hot chocolate|Snow'),
q('Name something a Canadian might do before a big snowstorm.','Buy groceries~food|Shovel|Fill gas tank~gas|Charge phone~charging')
],q('Name a food sold at a Canadian sugar shack besides pancakes.','Maple taffy~taffy'),[
q('Name a Canadian province people associate with seafood.','Nova Scotia|Newfoundland|British Columbia~BC|Prince Edward Island~PEI|New Brunswick'),
q('Name something people pack for a Canadian national park hike.','Water|Bear spray|Snacks|Map~trail map|Rain jacket'),
q('Name a popular filling for a Canadian butter tart variation.','Raisins|Pecans|Walnuts|Chocolate|Maple'),
q('Name a gift a Canadian might bring to a cottage host.','Wine|Flowers|Dessert|Snacks|Coffee'),
q('Name something that reminds Canadians of the first snowfall.','Snowflakes|Winter coats|Snowmen|Christmas|Slippery roads')
])
];
module.exports={canadaSeeds};
