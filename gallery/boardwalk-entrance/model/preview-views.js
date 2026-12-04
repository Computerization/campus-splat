// Optional inspection locations. Coordinates are relative to the measured facade grid;
// these are model-inspection cameras, not recordings or reconstructed survey poses.
export const gallerySweep={view:'窗外看廊',from:[-2.48,5.94,4.95],to:[5.55,5.94,4.95],target:[1.36,5.79,-.18],duration:7400};
export const galleryViews=[
 {label:gallerySweep.view,position:[-1.72,5.95,5.14],target:gallerySweep.target,fov:39,aspect:1.52,note:'点「横移看窗」或直接拖动：前方窗框和护栏遮住远处的不同廊墙、木门和灯具。此镜头用于检查三维视差，不是实拍相机。'},
 {label:'二层廊内',position:[-5.77,5.87,-1.04],target:[1.10,5.64,-2.50],fov:65,aspect:1.45,note:'从二层栏杆内侧沿廊看。内墙在玻璃之后，木门、踢脚与吊顶在各自的世界坐标上。两端为样段开口。'},
 {label:'三层廊内',position:[5.86,9.52,-1.00],target:[-1.26,9.40,-2.46],fov:65,aspect:1.45,note:'从三层另一端反向观察；这是一条独立楼层、全宽贯通的走廊，不是二层的背景图。'},
 {label:'剖开窗带',section:true,position:[-8.64,8.25,16.8],target:[0,6.75,-1.1],fov:40.5,aspect:1.52,note:'仅在此展示机位临时移开上层临院窗带，楼板、吊顶、门窗和整面内墙仍保留。导出始终包含完整立面。'},
 {label:'样段全貌',position:[-7.7,5.20,20.2],target:[0,5.05,.22],fov:42.5,aspect:1.38,note:'整段包括一楼木栈道玻璃双门和上方四跨、两层走廊。'}
];
