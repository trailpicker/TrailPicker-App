import DestinationSeason, { type SeasonProfile } from './DestinationSeason';
const profile: SeasonProfile = {
  recommendation: 'May 15 – September 30',
  summary: 'BC Parks lists these dates as the 2027 operating season. Reservations are required for overnight stays from May 28 through September 29. The dates describe park operations and booking rules, not a climate forecast.',
  months: ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((month,i)=>({month,status:i>=4&&i<=8?(i===6||i===7?'peak':'shoulder'):'outside'})),
  periods: [
    {title:'May 15–27 · Before peak reservations',description:'The operating season begins May 15. BC Parks lists first-come, first-served camping before the peak reservation period.',tradeoff:'No advance reservation is available for these nights. Check the official park page for current access and service information.'},
    {title:'May 28–September 29 · Reservation season',description:'Overnight stays require a reservation during this period. BC Parks releases the season on a single opening day.',tradeoff:'Campground availability determines which itineraries are possible.'},
    {title:'September 30 · End of operating season',description:'The published operating season ends September 30. Outside the operating season, BC Parks does not provide regular services on the trail.',tradeoff:'Off-season trips require self-sufficiency and separate preparation for winter conditions.'}
  ],
  weather: [
    {title:'Forecasts',description:'Use a forecast for the dates of your trip. A highway forecast does not describe conditions throughout the trail corridor.'},
    {title:'Elevation',description:'The route gains 800 m from the trailhead to the upper corridor. Plan clothing and overnight equipment for colder conditions at higher elevations.'},
    {title:'Park notices',description:'BC Parks posts trail advisories and closures on the official Berg Lake Trail page. Read them before departure.'}
  ],
  comparison: [
    {factor:'Operating status',values:['Outside season','Operating','Operating','Operating']},
    {factor:'Reservations',values:['Not available','Required from May 28','Required','Required through Sep 29']},
    {factor:'Snowbird Pass',values:['Closed May 1–Jul 1','Closed until Jul 1','Open outside closure','Open outside closure']},
    {factor:'Regular services',values:['Unavailable','Available in operating season','Available in operating season','Available through Sep 30']}
  ],
  serviceDates:[{label:'Operating season',value:'May 15 – September 30, 2027'},{label:'Reservation season',value:'May 28 – September 29, 2027'},{label:'Snowbird Pass closure',value:'May 1 – July 1 annually'}],
  restrictions:['Snowbird Pass closes annually from May 1 to July 1 to protect caribou calving.','Outside the operating season, BC Parks provides no regular services. Camping is first-come, first-served at designated sites.','The permanent campfire ban and boil-water advisory apply year-round. There is no cellular service on the trail.'],
  sources:[{label:'BC Parks · Berg Lake Trail',href:'https://bcparks.ca/mount-robson-park/berg-lake-trail/'},{label:'BC Parks · Backcountry reservations',href:'https://bcparks.ca/reservations/backcountry-camping/berg-lake-trail/'}]
};
export default function BergSeason(){return <DestinationSeason profile={profile}/>}
