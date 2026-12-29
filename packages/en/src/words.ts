const set = (words: string) => new Set(words.trim().split(/\s+/));

/** Words that the model calls names and that are none, whatever stands around them. A word that is also a name (Will, Ruby, Alexa) stays out of this list. */
export const NOT_NAMES = set(`
  hi hey hiya hello yo cheers thanks thank thx ta please pls sorry dear regards sincerely best kind warmly mate hun babe dude guys folks
  everyone everybody anyone someone nobody sir madam ma'am mum mom mummy mommy dad daddy gran nan nana grandma grandpa granny auntie aunt uncle
  bro sis boss team mr mrs ms miss mx dr prof rev yes no ok okay yep nope lol omg btw fyi
  customer client patient employee student tenant landlord guest driver manager supervisor teacher nurse doctor applicant candidate
  pet child children spouse husband wife partner father mother parent guardian brother sister son daughter cousin neighbour neighbor
  adresse nom prénom prenom courriel téléphone telephone nit cron mean median ni paye paeds tafe
  appa papa mama nonna nonno abuela abuelo oma opa
  name names email phone address date birth born mobile number passport licence license password username login account
  monday tuesday wednesday thursday friday saturday sunday mon tue tues wed thu thur thurs fri sat sun
  january february march july september october november december jan feb mar apr jun jul aug sep sept oct nov dec
  today tomorrow yesterday tonight morning afternoon evening easter christmas
  linkedin github gitlab bitbucket instagram insta facebook twitter youtube tiktok telegram whatsapp discord slack zoom skype signal
  snapchat reddit pinterest venmo zelle paypal stripe shopify amazon google gmail outlook excel powerpoint onedrive dropbox notion figma
  jira trello asana confluence sharepoint salesforce hubspot zendesk quickbooks xero docker postgres postgresql mysql sqlite mongodb redis
  kafka nginx apache linux ubuntu debian fedora centos windows android ios macos chrome safari firefox edge python javascript typescript
  django flask react angular laravel kubernetes terraform ansible grafana prometheus splunk datadog sentry webpack chatgpt gemini copilot
  van bay kitchen racquet bibs grams shorten rewrite summarize summarise translate draft
  adr fn payee payer fob handle rider dispatch dispatcher courier hob latch abeg wetin oga chale aiyo arrey inshallah
  nric pan ssn dob nhs tfn sin nino cvc cvv iban bic vat gst pin otp eta asap rsvp pto hr it qa ceo cto cfo coo vp gp er icu mri pdf csv sql
  api url json xml html css http https tcp udp dns vpn ssh usb gps sim imei sku ups usps dhl fedex tbd tbc am pm utc gmt est pst bst
  info warn warning error debug null true false get post put patch delete select insert update from where into note todo re fw fwd cc bcc
`);

/** Of those names the ones that are first names before anything else. With a capital letter inside a sentence they are somebody. */
export const FIRST_WORDS = set('will mark grace rose hope faith joy bill penny holly heather daisy lily olive dawn eve jack josh nick pat rob sue drew frank ernest');

/** Names that are everyday words too. One of them is masked where it was found, and not wherever the word stands. */
export const ALSO_WORDS = set(`
  will may mark grace rose hope faith joy bill rich art sandy penny amber ruby crystal jade pearl ivy holly heather daisy lily olive basil
  rosemary ginger angel chance chase hunter mason carter cooper taylor baker cook page reed wade brook brooke cliff dale glen heath lane miles
  royal sterling summer autumn april june august dawn eve gene grant jack josh lance nick pat rob sue drew frank ernest christian dean duke
  earl king prince major guy skip buddy sunny stormy rocky rusty dusty misty melody harmony destiny trinity serenity genesis nova star sky
  river ocean rain forest stone flint clay sage bliss honor honour justice liberty mercy patience prudence charity verity temperance young
  white black brown green gray grey wood woods hill hills field fields park parks church bishop pope abbott law wise strong sharp swift short
  long small little good best price cash money poor day days night winter snow frost rice bean pepper salt berry fox wolf lamb bird fish crane
  swan drake hawk bush west east north south england ireland france holland german french english love case cross banks bond book bell ball
  hand head foot power porter potter turner walker weaver fuller farmer fisher gardener shepherd smith waters wells rivers marsh moss lake
  mills moon sun gold silver diamond noble gay jolly merry blessing gift precious praise favour favor goodness godwin sunday monday friday
  jan mar ant bob buck chip dash don doc fern flora gale hank harry iris jay jean jimmy john john's josh kitty lee leigh link max mick mike
  norm ollie peg pierce ray rod sally sam scout sean sid ted teddy tim tom tony vic wally ward warren woody
`);
